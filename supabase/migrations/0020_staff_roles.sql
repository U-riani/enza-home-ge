-- =====================================================================
-- 0020 — ADMIN USERS, ROLES AND PERMISSIONS
-- Enza Home Georgia · specification §31.17, §33, §39, §60
--
-- Until now the panel had one shared HTTP Basic password. Two consequences,
-- both visible in the product: `audit_log.changed_by` says "admin" for every
-- change anyone has ever made, and a salesperson who can read an order can
-- also publish a price list. §33 asks explicitly for an "authorized role" on
-- a manual stock correction, which cannot be honoured by a system with one
-- role.
--
-- WHAT THIS DOES NOT DO: it does not replace the Basic gate. That stays as
-- the perimeter, and staff identity sits inside it. Swapping the perimeter
-- for a login screen in the same change would mean one mistake locks the
-- owner out of their own panel, with no way back that does not involve me.
--
-- THE BOOTSTRAP RULE, which is what makes that safe: while no active staff
-- row exists, the panel behaves exactly as it does today — whoever passes
-- Basic is the shared "admin" and may do everything. The moment the first
-- active staff row exists, a staff sign-in is required and permissions
-- apply. So this migration ships INERT: applying it changes nothing until
-- someone creates an account.
--
-- RECOVERY, for the day nobody can sign in: set `is_active = false` on every
-- row of `public.staff` (Supabase SQL editor), and the panel returns to
-- shared-admin mode. This is written here because a recovery procedure that
-- lives only in someone's memory is not a recovery procedure.
--
-- The role list is a first cut: §60 defers the real matrix. It is kept small
-- and the permission map itself lives in `src/lib/admin-roles.ts`, where it
-- is diffable and tested.
-- =====================================================================

create table if not exists public.staff (
  /** the Supabase auth user; staff sign in with email and password */
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  full_name  text not null,
  role       text not null,
  is_active  boolean not null default true,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint staff_role_known check (role in ('OWNER', 'MANAGER', 'SALES', 'VIEWER')),
  constraint staff_name_given check (length(btrim(full_name)) between 2 and 120),
  constraint staff_email_given check (position('@' in email) > 1)
);

comment on table public.staff is
  'Admin panel accounts and their roles (§31.17). An auth user with no row here has no admin rights at all; a row with is_active = false has none either.';

create index if not exists staff_active_idx on public.staff (is_active, role);

drop trigger if exists staff_touch on public.staff;
create trigger staff_touch
  before update on public.staff
  for each row execute function public.touch_updated_at();

-- Only the service role, behind the Basic gate, reads or writes this. A staff
-- member's own session must never be able to read the table that decides what
-- that session may do.
alter table public.staff enable row level security;

-- ---------------------------------------------------------------------
-- the management screen's view: the row plus what auth knows
-- ---------------------------------------------------------------------
create or replace view public.v_admin_staff as
select
  s.id,
  s.email,
  s.full_name,
  s.role,
  s.is_active,
  s.created_by,
  s.created_at,
  u.last_sign_in_at,
  u.email_confirmed_at,
  (select count(*) from public.audit_log a where a.changed_by = s.email)::int as changes_made
from public.staff s
join auth.users u on u.id = s.id;

comment on view public.v_admin_staff is
  'Staff for the admin panel (§31.17). Owner-rights view: it reads auth.users, so the public roles must never hold a grant on it.';

revoke all on public.v_admin_staff from anon, authenticated, public;
grant select on public.v_admin_staff to service_role;

-- ---------------------------------------------------------------------
-- writes, each one audited (§39)
--
-- These are functions rather than plain updates for one reason: the audit row
-- and the change must not be able to come apart. A role granted with no trail
-- is the one change nobody can explain later.
-- ---------------------------------------------------------------------
create or replace function public.add_staff(
  p_id uuid, p_email text, p_name text, p_role text, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from auth.users where id = p_id) then
    raise exception 'AUTH_USER_NOT_FOUND' using errcode = 'P0001';
  end if;

  insert into public.staff (id, email, full_name, role, created_by)
  values (p_id, btrim(p_email), btrim(p_name), p_role, p_by);

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('staff', p_id::text, 'CREATE', 'role', null, p_role, p_by,
          'account created for ' || btrim(p_email));
end;
$$;

create or replace function public.set_staff_role(
  p_staff uuid, p_role text, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old text;
begin
  select role into v_old from public.staff where id = p_staff;
  if v_old is null then
    raise exception 'STAFF_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_old = p_role then
    return;
  end if;

  -- a panel with no owner left has nobody who can appoint one
  if v_old = 'OWNER' and p_role <> 'OWNER'
     and (select count(*) from public.staff
           where role = 'OWNER' and is_active and id <> p_staff) = 0 then
    raise exception 'LAST_OWNER' using errcode = 'P0001';
  end if;

  update public.staff set role = p_role where id = p_staff;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by)
  values ('staff', p_staff::text, 'ROLE', 'role', v_old, p_role, p_by);
end;
$$;

create or replace function public.set_staff_active(
  p_staff uuid, p_active boolean, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.staff;
begin
  select * into v_row from public.staff where id = p_staff;
  if v_row.id is null then
    raise exception 'STAFF_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_row.is_active = p_active then
    return;
  end if;

  if v_row.role = 'OWNER' and not p_active
     and (select count(*) from public.staff
           where role = 'OWNER' and is_active and id <> p_staff) = 0 then
    raise exception 'LAST_OWNER' using errcode = 'P0001';
  end if;

  update public.staff set is_active = p_active where id = p_staff;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by)
  values ('staff', p_staff::text, 'ACTIVE', 'is_active',
          v_row.is_active::text, p_active::text, p_by);
end;
$$;

/**
 * A password reset leaves a trail; the password does not.
 *
 * Without custom SMTP there is no reset email on this project, so the owner
 * setting a new password by hand IS the recovery path — and a recovery path
 * with no audit row is indistinguishable from someone taking over an account.
 */
create or replace function public.log_staff_password_reset(
  p_staff uuid, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.staff where id = p_staff) then
    raise exception 'STAFF_NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('staff', p_staff::text, 'PASSWORD', 'password', null, 'reset', p_by,
          'password set by an owner');
end;
$$;

comment on function public.set_staff_active(uuid, boolean, text) is
  'Activates or deactivates an admin account (§31.17). Refuses to remove the last active owner — a panel with no owner has nobody who can appoint one.';

-- ---------------------------------------------------------------------
-- §37, §38 — the history screen learns to name a staff change
--
-- 0014's view with one branch added. Copied, not rewritten: the rest of the
-- CASE is what makes every other entity type readable.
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
  end as subject
from public.audit_log a;

comment on view public.v_admin_history is
  'The audit trail with a human-readable subject (§37, §38). Admin-only, like the table it reads.';

revoke all on public.v_admin_history from anon, authenticated, public;
grant select on public.v_admin_history to service_role;
