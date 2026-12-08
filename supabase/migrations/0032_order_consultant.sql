-- =====================================================================
-- 0032 — THE CONSULTANT ON AN ORDER
-- Enza Home Georgia · owner's request, 2026-11-13
--
-- THE COMPLAINT THIS ANSWERS. `audit_log.changed_by` says "admin" for every
-- change anyone has ever made to an order, so „which consultant confirmed
-- this" has no answer. Half of that is already solved and unused: migration
-- 0020 built named staff accounts, and in enforced mode `changed_by` is the
-- signed-in person's e-mail. What was missing is the other half — WHO IS
-- RESPONSIBLE for the order, which is not the same question as who clicked
-- the button. A manager may move a status for a consultant who is with a
-- customer; the sale still belongs to the consultant.
--
-- So two different facts, kept apart on purpose:
--
--   · `orders.consultant_*` — the responsible salesperson, named when the
--     order is worked. One per order, replaceable, every replacement audited;
--   · `audit_log.changed_by` — the account that performed this one action.
--     Untouched by this migration; it is already correct once accounts exist.
--
-- THE CONSULTANT MUST BE A REAL STAFF MEMBER. The name is read from
-- `public.staff` inside the function rather than taken from the caller, so
-- the field cannot fill up with „nino", „Nino C." and „nino c" and become
-- impossible to total. An e-mail that is not an active staff row is refused.
--
-- WHEN IT IS REQUIRED. Only once at least one active staff row exists —
-- which is exactly the condition that switches the panel from the shared
-- password to named accounts (0020's bootstrap rule). Before that there is no
-- list to choose from, so `set_order_status` behaves exactly as it does
-- today; after it, a status move must say whose order it is. The guard lives
-- here rather than in the route because a rule enforced only in the browser
-- is a rule that holds until someone uses curl.
--
-- NOTE for `supabase/checks/0018_apply_and_verify.py`: it calls
-- `set_order_status` with 'check'. That still works on a database with no
-- active staff; against one that has staff, its orders need a consultant
-- first. Verification scripts, not production paths.
-- =====================================================================

alter table public.orders
  add column if not exists consultant_email  text,
  add column if not exists consultant_name   text,
  add column if not exists consultant_set_at timestamptz,
  add column if not exists consultant_set_by text;

comment on column public.orders.consultant_email is
  'The responsible consultant (staff e-mail), named when the order is worked. NOT who performed a given change — that is audit_log.changed_by.';
comment on column public.orders.consultant_name is
  'Copied from public.staff at the moment of assignment, so the order still reads correctly after the person is renamed or deactivated.';
comment on column public.orders.consultant_set_by is
  'The account that assigned the consultant, which may be a manager rather than the consultant themselves.';

-- „how many orders did this consultant handle" has to be answerable without
-- a full scan, and the admin lists filter by it
create index if not exists orders_consultant_idx
  on public.orders (consultant_email, created_at desc);

-- ---------------------------------------------------------------------
-- assignment
--
-- A function rather than an update for the same reason as every other write
-- in this schema: the change and its audit row must not be able to come
-- apart. A sale that changed hands with no trail is the one change nobody can
-- explain afterwards.
-- ---------------------------------------------------------------------
create or replace function public.set_order_consultant(
  p_order uuid, p_email text, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_old   text;
  v_name  text;
begin
  if v_email = '' then
    raise exception 'CONSULTANT_REQUIRED' using errcode = 'P0001';
  end if;

  select consultant_email into v_old from public.orders where id = p_order;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- the name comes from the staff row, never from the caller
  select full_name into v_name
    from public.staff
   where lower(email) = v_email and is_active;
  if v_name is null then
    raise exception 'CONSULTANT_NOT_STAFF' using errcode = 'P0001';
  end if;

  if lower(coalesce(v_old, '')) = v_email then
    return;
  end if;

  update public.orders
     set consultant_email  = v_email,
         consultant_name   = v_name,
         consultant_set_at = now(),
         consultant_set_by = p_by
   where id = p_order;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by)
  values ('order', p_order::text, 'CONSULTANT', 'consultant', v_old, v_email, p_by);
end;
$$;

comment on function public.set_order_consultant(uuid, text, text) is
  'Names the consultant responsible for an order (owner''s request 2026-11-13). The e-mail must be an active staff row; the display name is read from it.';

-- ---------------------------------------------------------------------
-- the status move now has to say whose order it is
--
-- Replaces 0018's version. Everything below the new guard is 0018 verbatim —
-- the §15.2/§15.3 reservation handling and the cancellation path are NOT
-- being changed here, and are repeated only because Postgres has no way to
-- add a check to the front of an existing function body.
-- ---------------------------------------------------------------------
create or replace function public.set_order_status(
  p_order uuid, p_status text, p_by text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old        text;
  v_consultant text;
begin
  select status, consultant_email into v_old, v_consultant
    from public.orders where id = p_order;
  if v_old is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_old = p_status then
    return;
  end if;

  -- Checked AFTER the no-op return: re-saving the status an order already has
  -- changes nothing and must not be refused.
  --
  -- The condition is 0020's bootstrap rule restated — no active staff means
  -- no consultants to choose from, so the panel keeps working as it did
  -- before accounts existed instead of refusing every status move.
  if v_consultant is null
     and exists (select 1 from public.staff where is_active) then
    raise exception 'CONSULTANT_REQUIRED' using errcode = 'P0001';
  end if;

  update public.orders set status = p_status where id = p_order;

  -- §15.2: confirming an order does NOT free the stock. The hold becomes a
  -- pending-deduction hold and keeps reducing availability until APEX shows
  -- the movement. §15.3: what APEX showed at this moment is recorded with
  -- it, because that is the number a later drop has to be measured against.
  if p_status = 'CREATED_IN_APEX' then
    update public.inventory_reservations r
       set status = 'PENDING_APEX_DEDUCTION',
           apex_quantity_at_pending = i.apex_quantity
      from public.inventory i
     where r.order_id = p_order and r.status = 'ACTIVE'
       and i.product_id = r.product_id and i.warehouse_id = r.warehouse_id;

    -- a hold with no inventory row has nothing to measure against; it still
    -- becomes pending, and stays unreleasable until a sync creates the row
    update public.inventory_reservations
       set status = 'PENDING_APEX_DEDUCTION'
     where order_id = p_order and status = 'ACTIVE';
  end if;

  if p_status = 'CANCELLED' then
    update public.inventory_reservations
       set status = 'CANCELLED', released_at = now(),
           release_reason = coalesce(nullif(btrim(p_reason), ''), 'order cancelled')
     where order_id = p_order and status in ('ACTIVE', 'PENDING_APEX_DEDUCTION');
    update public.orders
       set cancelled_reason = nullif(btrim(p_reason), '')
     where id = p_order;
  end if;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'STATUS', 'status', v_old, p_status, p_by,
          nullif(btrim(p_reason), ''));
end;
$$;

-- ---------------------------------------------------------------------
-- who is on the orders, for the panel's own reporting
-- ---------------------------------------------------------------------
create or replace view public.v_consultant_orders as
select
  s.email,
  s.full_name,
  s.role,
  s.is_active,
  count(o.id)::int                                             as orders_total,
  count(o.id) filter (where o.status = 'COMPLETED')::int        as orders_completed,
  count(o.id) filter (where o.status = 'CANCELLED')::int        as orders_cancelled,
  coalesce(sum(o.total) filter (where o.status <> 'CANCELLED'), 0)::numeric(12,2)
                                                               as value_total,
  max(o.created_at)                                            as last_order_at
from public.staff s
left join public.orders o on lower(o.consultant_email) = lower(s.email)
group by s.email, s.full_name, s.role, s.is_active;

comment on view public.v_consultant_orders is
  'Per-consultant order totals (owner''s request 2026-11-13). Reads public.staff, so the public roles must never hold a grant on it.';

revoke all on public.v_consultant_orders from anon, authenticated, public;
grant select on public.v_consultant_orders to service_role;

revoke all on function public.set_order_consultant(uuid, text, text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- the journal names the consultant on the order
--
-- 0020's view with ONE column added at the end — `create or replace` can only
-- append, and the rest of the CASE is what makes every other entity type
-- readable, so it is copied rather than rewritten.
--
-- HONEST ABOUT WHAT IT SHOWS: this is the consultant the order has NOW, not
-- the one it had when that row was written. For the row that changed the
-- consultant, `old_value → new_value` is the record of the handover; the
-- screen says as much in its column heading.
-- ---------------------------------------------------------------------
create or replace view public.v_admin_history as
select
  a.id,
  a.entity_type,
  a.entity_id,
  a.action,
  a.field,
  a.old_value,
  a.new_value,
  a.changed_by,
  a.reason,
  a.changed_at,
  case a.entity_type
    when 'product'   then (select p.sku || ' · ' || p.name_ka from public.products p where p.id::text = a.entity_id)
    when 'order'     then (select o.order_number from public.orders o where o.id::text = a.entity_id)
    when 'promotion' then (select pr.title_ka from public.promotions pr where pr.id::text = a.entity_id)
    when 'inventory' then (select p.sku from public.inventory i
                             join public.products p on p.id = i.product_id
                            where i.id::text = a.entity_id)
    when 'staff'     then (select s.full_name || ' · ' || s.email from public.staff s
                            where s.id::text = a.entity_id)
    when 'setting'   then a.entity_id
    else null
  end as subject,
  case a.entity_type
    when 'order' then (select o.consultant_name
                         from public.orders o
                        where o.id::text = a.entity_id)
    else null
  end as consultant
from public.audit_log a;

comment on view public.v_admin_history is
  'The audit trail with a human-readable subject (§37, §38) and, for an order, the consultant it is assigned to now (owner''s request 2026-11-13). Admin-only, like the table it reads.';

revoke all on public.v_admin_history from anon, authenticated, public;
grant select on public.v_admin_history to service_role;
