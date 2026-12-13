-- Independent physical-item inventory. No change to legacy catalogue or checkout.
begin;
create table public.erp_component_warehouses (
  warehouse_id text primary key check (length(btrim(warehouse_id)) between 1 and 200),
  name text not null check (length(btrim(name)) between 1 and 500),
  sellable boolean not null default false
);
create table public.erp_component_inventory (
  erp_id text not null references public.erp_items(erp_id),
  warehouse_id text not null references public.erp_component_warehouses(warehouse_id),
  quantity integer not null check (quantity >= 0),
  primary key (erp_id, warehouse_id)
);
create index erp_component_inventory_warehouse_idx on public.erp_component_inventory(warehouse_id,erp_id);
create table public.erp_component_feed (
  singleton boolean primary key default true check (singleton),
  captured_at timestamptz not null,
  imported_at timestamptz not null default now(),
  item_count integer not null,
  warehouse_count integer not null,
  stock_count integer not null
);
alter table public.erp_component_warehouses enable row level security;
alter table public.erp_component_inventory enable row level security;
alter table public.erp_component_feed enable row level security;
revoke all on public.erp_component_warehouses,public.erp_component_inventory,public.erp_component_feed from public,anon,authenticated,service_role;
grant select on public.erp_component_warehouses,public.erp_component_inventory,public.erp_component_feed to service_role;

-- Full, authoritative snapshot. All validation and replacement occur in a
-- single transaction. No inferred zero from a failed or empty feed.
create function public.import_component_feed(p_feed jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_at timestamptz; v_items integer; v_warehouses integer; v_stock integer;
begin
  perform pg_advisory_xact_lock(hashtext('erp-component-engine'));
  if p_feed is null or jsonb_typeof(p_feed) is distinct from 'object'
    or p_feed->'complete' is distinct from 'true'::jsonb
    or jsonb_typeof(p_feed->'items') is distinct from 'array'
    or jsonb_typeof(p_feed->'warehouses') is distinct from 'array'
    or jsonb_typeof(p_feed->'stock') is distinct from 'array'
    or jsonb_typeof(p_feed->'captured_at') is distinct from 'string'
    then raise exception 'INVALID_COMPONENT_FEED'; end if;
  v_at := (p_feed->>'captured_at')::timestamptz;
  if v_at > now()+interval '5 minutes' or exists(select 1 from public.erp_component_feed where captured_at >= v_at)
    then raise exception 'STALE_COMPONENT_FEED'; end if;
  v_items := jsonb_array_length(p_feed->'items');
  v_warehouses := jsonb_array_length(p_feed->'warehouses');
  v_stock := jsonb_array_length(p_feed->'stock');
  if v_items=0 or v_warehouses=0 or v_stock=0 then raise exception 'EMPTY_COMPONENT_FEED'; end if;
  if exists(select 1 from jsonb_array_elements(p_feed->'items') t(x)
    where jsonb_typeof(x->'erp_id') is distinct from 'string'
      or jsonb_typeof(x->'name') is distinct from 'string'
      or coalesce(length(btrim(x->>'erp_id')),0) not between 1 and 200
      or coalesce(length(btrim(x->>'name')),0) not between 1 and 500
      or x->>'erp_id' <> btrim(x->>'erp_id')
      or coalesce(jsonb_typeof(x->'barcode'),'null') not in ('string','null')
      or coalesce(jsonb_typeof(x->'article_code'),'null') not in ('string','null')
      or coalesce(jsonb_typeof(x->'inner_code'),'null') not in ('string','null'))
    then raise exception 'INVALID_ERP_ITEM'; end if;
  if exists(select 1 from jsonb_array_elements(p_feed->'warehouses') t(x)
    where jsonb_typeof(x->'warehouse_id') is distinct from 'string'
      or jsonb_typeof(x->'name') is distinct from 'string'
      or jsonb_typeof(x->'sellable') is distinct from 'boolean'
      or coalesce(length(btrim(x->>'warehouse_id')),0) not between 1 and 200
      or coalesce(length(btrim(x->>'name')),0) not between 1 and 500
      or x->>'warehouse_id' <> btrim(x->>'warehouse_id'))
    then raise exception 'INVALID_ERP_WAREHOUSE'; end if;
  if exists(select 1 from jsonb_array_elements(p_feed->'stock') t(x)
    where jsonb_typeof(x->'erp_id') is distinct from 'string'
      or jsonb_typeof(x->'warehouse_id') is distinct from 'string'
      or jsonb_typeof(x->'quantity') is distinct from 'number'
      or coalesce(x->>'quantity','') !~ '^(0|[1-9][0-9]{0,9})$')
    then raise exception 'INVALID_COMPONENT_QUANTITY'; end if;
  if exists(select 1 from jsonb_array_elements(p_feed->'stock') t(x)
    where (x->>'quantity')::numeric > 2147483647)
    then raise exception 'INVALID_COMPONENT_QUANTITY'; end if;

  drop table if exists pg_temp.component_feed_items;
  drop table if exists pg_temp.component_feed_warehouses;
  drop table if exists pg_temp.component_feed_stock;
  create temp table component_feed_items (like public.erp_items including constraints including indexes) on commit drop;
  create temp table component_feed_warehouses (like public.erp_component_warehouses including constraints including indexes) on commit drop;
  create temp table component_feed_stock (like public.erp_component_inventory including constraints including indexes) on commit drop;
  insert into pg_temp.component_feed_items(erp_id,barcode,article_code,inner_code,name,updated_at)
    select erp_id,nullif(btrim(barcode),''),nullif(btrim(article_code),''),nullif(btrim(inner_code),''),name,now()
    from jsonb_to_recordset(p_feed->'items') as x(erp_id text,barcode text,article_code text,inner_code text,name text);
  insert into pg_temp.component_feed_warehouses
    select warehouse_id,name,sellable from jsonb_to_recordset(p_feed->'warehouses') as x(warehouse_id text,name text,sellable boolean);
  insert into pg_temp.component_feed_stock
    select erp_id,warehouse_id,quantity from jsonb_to_recordset(p_feed->'stock') as x(erp_id text,warehouse_id text,quantity integer);
  if exists(select 1 from pg_temp.component_feed_stock s
    left join pg_temp.component_feed_items e using(erp_id)
    left join pg_temp.component_feed_warehouses w using(warehouse_id)
    where e.erp_id is null or w.warehouse_id is null)
    then raise exception 'UNKNOWN_COMPONENT_FEED_REFERENCE'; end if;

  insert into public.erp_items(erp_id,barcode,article_code,inner_code,name)
    select erp_id,barcode,article_code,inner_code,name from pg_temp.component_feed_items
    on conflict(erp_id) do update set barcode=excluded.barcode,article_code=excluded.article_code,inner_code=excluded.inner_code,name=excluded.name;
  update public.erp_component_warehouses set sellable=false
    where not exists(select 1 from pg_temp.component_feed_warehouses w where w.warehouse_id=erp_component_warehouses.warehouse_id);
  insert into public.erp_component_warehouses select * from pg_temp.component_feed_warehouses
    on conflict(warehouse_id) do update set name=excluded.name,sellable=excluded.sellable;
  delete from public.erp_component_inventory;
  insert into public.erp_component_inventory select * from pg_temp.component_feed_stock;
  insert into public.erp_component_feed(singleton,captured_at,item_count,warehouse_count,stock_count)
    values(true,v_at,v_items,v_warehouses,v_stock)
    on conflict(singleton) do update set captured_at=excluded.captured_at,imported_at=now(),
      item_count=excluded.item_count,warehouse_count=excluded.warehouse_count,stock_count=excluded.stock_count;
  insert into public.audit_log(entity_type,entity_id,action,field,new_value,changed_by,reason)
    values('integration','component-feed','IMPORT','snapshot',v_at::text,'component-feed','Full physical inventory snapshot; legacy inventory untouched');
  return jsonb_build_object('captured_at',v_at,'items',v_items,'warehouses',v_warehouses,'stock_rows',v_stock);
end;
$$;

-- Subtract existing legacy reservations as a conservative preview, but do
-- not use this view for live checkout: legacy locks are not shared yet.
create view public.v_component_available_stock with(security_invoker=true) as
select i.erp_id,i.warehouse_id,greatest(0::bigint,i.quantity::bigint-coalesce(r.reserved,0)) as available
from public.erp_component_inventory i
join public.erp_component_warehouses w using(warehouse_id)
left join (
  select p.apex_product_code as erp_id, w.apex_warehouse_code as warehouse_id,sum(r.quantity)::bigint as reserved
  from public.inventory_reservations r join public.products p on p.id=r.product_id
  join public.warehouses w on w.id=r.warehouse_id
  where r.status in ('ACTIVE','PENDING_APEX_DEDUCTION') and p.apex_product_code is not null
  group by p.apex_product_code,w.apex_warehouse_code
) r using(erp_id,warehouse_id)
where w.sellable;
revoke all on public.v_component_available_stock from public,anon,authenticated,service_role;

create function public.preview_component_stock(p_sku text)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with bom as (
    select c.erp_id,c.required_quantity from public.product_component_drafts c
    join public.products p on p.id=c.product_id where p.sku=p_sku
  ), per_warehouse as (
    select w.warehouse_id,w.name,min(coalesce(s.available,0)/b.required_quantity) as complete_units
    from public.erp_component_warehouses w cross join bom b
    left join public.v_component_available_stock s on s.warehouse_id=w.warehouse_id and s.erp_id=b.erp_id
    where w.sellable group by w.warehouse_id,w.name
  )
  select jsonb_build_object('captured_at',(select captured_at from public.erp_component_feed),
    'mapped',exists(select 1 from bom),
    'available',case when exists(select 1 from public.erp_component_feed) and exists(select 1 from bom)
      then coalesce((select sum(complete_units) from per_warehouse),0) else null end,
    'warehouses',coalesce((select jsonb_agg(to_jsonb(w) order by w.warehouse_id) from per_warehouse w),'[]'::jsonb))
  where exists(select 1 from public.products where sku=p_sku);
$$;
revoke all on function public.import_component_feed(jsonb),public.preview_component_stock(text) from public,anon,authenticated;
grant execute on function public.import_component_feed(jsonb),public.preview_component_stock(text) to service_role;
commit;
