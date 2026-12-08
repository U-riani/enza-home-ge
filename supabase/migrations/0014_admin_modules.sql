-- =====================================================================
-- 0014 — ADMIN MODULES
-- Enza Home Georgia · specification §31 (4, 12, 13), §37, §38
--
-- Three modules the specification lists and the panel does not have:
-- Customers, Order History and Product History. All three read data that
-- already exists; none of them needed a new table.
--
-- The dashboard is included because it currently LIES: it counts the 600
-- products compiled into `src/data/products.ts`, while the catalogue has
-- 4,355. A panel whose first screen is wrong teaches its user to distrust
-- the rest of it.
--
-- SECURITY. These views read customer emails and the full audit trail.
-- They run as their owner (no `security_invoker`), which is what lets them
-- reach `auth.users` at all — so the public roles are revoked explicitly
-- and only the service role, behind the admin password, may read them.
-- =====================================================================

create or replace view public.v_admin_customers as
select
  c.id,
  u.email,
  c.first_name,
  c.last_name,
  c.phone,
  c.phone_verified_at,
  c.created_at,
  u.last_sign_in_at,
  u.raw_app_meta_data->>'provider' as provider,
  (select count(*) from public.orders o where o.customer_id = c.id)::int        as orders_count,
  (select coalesce(sum(o.total), 0) from public.orders o
     where o.customer_id = c.id and o.status not in ('CANCELLED'))              as orders_total,
  (select count(*) from public.customer_addresses a where a.customer_id = c.id)::int as addresses_count
from public.customers c
join auth.users u on u.id = c.id;

comment on view public.v_admin_customers is
  'Customers for the admin panel (§31.4). Owner-rights view: reads auth.users, so the public roles must never hold a grant on it.';

revoke all on public.v_admin_customers from anon, authenticated, public;
grant select on public.v_admin_customers to service_role;

-- ---------------------------------------------------------------------
-- §31.1 the dashboard, counting what is actually there
-- ---------------------------------------------------------------------
create or replace view public.v_admin_dashboard as
select
  (select count(*) from public.products)::int                                   as products_total,
  (select count(*) from public.products where is_visible and is_active)::int    as products_visible,
  (select count(apex_product_code) from public.products)::int                   as products_with_apex_code,
  (select count(*) from public.v_active_prices)::int                            as prices_active,
  (select count(*) from public.orders)::int                                     as orders_total,
  (select count(*) from public.orders where status = 'NEW')::int                as orders_new,
  (select count(*) from public.special_order_requests)::int                     as requests_total,
  (select count(*) from public.special_order_requests where status = 'NEW')::int as requests_new,
  (select count(*) from public.customers)::int                                  as customers_total,
  (select count(*) from public.customers where phone_verified_at is not null)::int as customers_verified,
  (select count(*) from public.inventory)::int                                  as inventory_rows,
  (select max(last_apex_sync_at) from public.inventory)                         as last_apex_sync,
  (select count(*) from public.promotions where is_active)::int                 as promotions_active;

comment on view public.v_admin_dashboard is
  'One row of real figures for the admin home (§31.1). Replaces counts taken from the compiled catalogue, which stopped being the catalogue.';

revoke all on public.v_admin_dashboard from anon, authenticated, public;
grant select on public.v_admin_dashboard to service_role;

-- ---------------------------------------------------------------------
-- §37, §38 history
--
-- One trail, not two: products, orders, prices, stock corrections,
-- promotions and settings all already write to `audit_log` (§39). The
-- screen filters it; nothing needed duplicating.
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
  -- a row that only says "product 7f3e…" costs the reader a second query
  case a.entity_type
    when 'product'   then (select p.sku || ' · ' || p.name_ka from public.products p where p.id::text = a.entity_id)
    when 'order'     then (select o.order_number from public.orders o where o.id::text = a.entity_id)
    when 'promotion' then (select pr.title_ka from public.promotions pr where pr.id::text = a.entity_id)
    when 'inventory' then (select p.sku from public.inventory i
                             join public.products p on p.id = i.product_id
                            where i.id::text = a.entity_id)
    when 'setting'   then a.entity_id
    else null
  end as subject
from public.audit_log a;

comment on view public.v_admin_history is
  'The audit trail with a human-readable subject (§37, §38). Admin-only, like the table it reads.';

revoke all on public.v_admin_history from anon, authenticated, public;
grant select on public.v_admin_history to service_role;
