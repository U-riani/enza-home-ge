-- Transactional component reservation foundation. Deliberately not called by
-- public checkout or exposed to service_role until lifecycle/cutover is ready.
begin;
create table public.order_item_component_allocations (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  erp_id text not null references public.erp_items(erp_id) on delete restrict,
  warehouse_id text not null references public.erp_component_warehouses(warehouse_id) on delete restrict,
  warehouse_name_at_purchase text not null,
  name_at_purchase text not null,
  barcode_at_purchase text,
  article_code_at_purchase text,
  inner_code_at_purchase text,
  mapping_revision integer not null check(mapping_revision>0),
  required_per_unit integer not null check(required_per_unit between 1 and 10000),
  website_units integer not null check(website_units between 1 and 99),
  physical_quantity integer generated always as (required_per_unit*website_units) stored,
  created_at timestamptz not null default now(),
  unique(order_item_id,erp_id,warehouse_id)
);
create index component_allocations_stock_idx on public.order_item_component_allocations(erp_id,warehouse_id);
alter table public.order_item_component_allocations enable row level security;
revoke all on public.order_item_component_allocations from public,anon,authenticated,service_role;

-- All allocations currently count as open holds. No automatic release until
-- cancellation, returns and reflected ERP deduction have verified semantics.
create or replace view public.v_component_available_stock with(security_invoker=true) as
select i.erp_id,i.warehouse_id,
  greatest(0::bigint,i.quantity::bigint-coalesce(r.reserved,0)-coalesce(c.reserved,0)) as available
from public.erp_component_inventory i
join public.erp_component_warehouses w using(warehouse_id)
left join (
  select p.apex_product_code as erp_id,w.apex_warehouse_code as warehouse_id,sum(r.quantity)::bigint as reserved
  from public.inventory_reservations r join public.products p on p.id=r.product_id
  join public.warehouses w on w.id=r.warehouse_id
  where r.status in ('ACTIVE','PENDING_APEX_DEDUCTION') and p.apex_product_code is not null
  group by p.apex_product_code,w.apex_warehouse_code
) r using(erp_id,warehouse_id)
left join (
  select erp_id,warehouse_id,sum(physical_quantity)::bigint as reserved
  from public.order_item_component_allocations group by erp_id,warehouse_id
) c using(erp_id,warehouse_id)
where w.sellable;
revoke all on public.v_component_available_stock from public,anon,authenticated,service_role;

-- The database-owner-only entry point is for rollback-only local tests.
-- The caller must create the order and lines in the same transaction.
-- Allocation and feed replacement share a global lock; locking products
-- prevents their mapping drafts from being replaced during allocation.
-- Greedy, deterministic allocation can conservatively reject an otherwise
-- feasible multi-SKU basket; it cannot split a single unit across warehouses.
create function public.reserve_component_order(p_order uuid)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  v_line record; v_loc record; v_remaining integer; v_take integer;
  v_revision integer; v_status text; v_apex text;
begin
  perform pg_advisory_xact_lock(hashtext('erp-component-engine'));
  select status,apex_order_number into v_status,v_apex from public.orders where id=p_order for update;
  if not found or v_status<>'NEW' or v_apex is not null then raise exception 'COMPONENT_ORDER_NOT_NEW'; end if;
  if not exists(select 1 from public.erp_component_feed where captured_at>=now()-interval '24 hours' and captured_at<=now()+interval '5 minutes')
    then raise exception 'COMPONENT_STOCK_STALE'; end if;
  if exists(select 1 from public.inventory_reservations where order_id=p_order)
    or exists(select 1 from public.order_item_component_allocations a join public.order_items oi on oi.id=a.order_item_id where oi.order_id=p_order)
    then raise exception 'COMPONENT_ORDER_ALREADY_RESERVED'; end if;
  if not exists(select 1 from public.order_items where order_id=p_order)
    or exists(select 1 from public.order_items where order_id=p_order and (status<>'ACTIVE' or product_id is null or quantity not between 1 and 99))
    then raise exception 'INVALID_COMPONENT_ORDER'; end if;
  perform p.id from public.products p
    where p.id in (select product_id from public.order_items where order_id=p_order)
    order by p.id for update;
  for v_line in select id,product_id,sku_at_purchase,quantity from public.order_items
    where order_id=p_order order by quantity desc,product_id,id for update
  loop
    select revision into v_revision from public.product_mapping_drafts where product_id=v_line.product_id;
    if not found or not exists(select 1 from public.product_component_drafts where product_id=v_line.product_id)
      then raise exception 'COMPONENT_MAPPING_MISSING: %',v_line.sku_at_purchase; end if;
    v_remaining := v_line.quantity;
    for v_loc in
      select w.warehouse_id,w.name,
        min(coalesce(s.available,0)/c.required_quantity) as complete_units
      from public.erp_component_warehouses w
      cross join public.product_component_drafts c
      left join public.v_component_available_stock s on s.warehouse_id=w.warehouse_id and s.erp_id=c.erp_id
      where w.sellable and c.product_id=v_line.product_id
      group by w.warehouse_id,w.name
      order by complete_units desc,w.warehouse_id
    loop
      exit when v_remaining=0;
      v_take := least(v_remaining::bigint,v_loc.complete_units)::integer;
      if v_take<=0 then continue; end if;
      insert into public.order_item_component_allocations(
        order_item_id,erp_id,warehouse_id,warehouse_name_at_purchase,name_at_purchase,
        barcode_at_purchase,article_code_at_purchase,inner_code_at_purchase,mapping_revision,
        required_per_unit,website_units)
      select v_line.id,e.erp_id,v_loc.warehouse_id,v_loc.name,e.name,e.barcode,e.article_code,e.inner_code,
        v_revision,c.required_quantity,v_take
      from public.product_component_drafts c join public.erp_items e using(erp_id)
      where c.product_id=v_line.product_id;
      v_remaining := v_remaining-v_take;
    end loop;
    if v_remaining<>0 then raise exception 'COMPONENT_STOCK_SHORT: % missing %',v_line.sku_at_purchase,v_remaining; end if;
  end loop;
  insert into public.audit_log(entity_type,entity_id,action,field,new_value,changed_by,reason)
    values('order',p_order::text,'RESERVE','component_allocations','reserved','component-engine','Development-only allocation');
  return jsonb_build_object('order_id',p_order,'reserved',true);
end;
$$;
revoke all on function public.reserve_component_order(uuid) from public,anon,authenticated,service_role;

-- Saved historical codes, not the current product or draft mapping.
create function public.read_order_component_allocations(p_order uuid)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'order_item_id',oi.id,'sku',oi.sku_at_purchase,'product_name',oi.product_name_at_purchase,
    'erp_id',a.erp_id,'warehouse_id',a.warehouse_id,'warehouse_name',a.warehouse_name_at_purchase,
    'name',a.name_at_purchase,'barcode',a.barcode_at_purchase,'article_code',a.article_code_at_purchase,
    'inner_code',a.inner_code_at_purchase,'required_per_unit',a.required_per_unit,
    'website_units',a.website_units,'physical_quantity',a.physical_quantity,
    'mapping_revision',a.mapping_revision
  ) order by oi.id,a.warehouse_id,a.erp_id),'[]'::jsonb)
  from public.order_item_component_allocations a join public.order_items oi on oi.id=a.order_item_id
  where oi.order_id=p_order;
$$;
revoke all on function public.read_order_component_allocations(uuid) from public,anon,authenticated;
grant execute on function public.read_order_component_allocations(uuid) to service_role;
commit;
