-- Phase 3.2.6: same-database source bridge, local operator only.
-- Does not enable checkout, approve compositions, change website prices or schedule jobs.
begin;
create or replace function public.import_component_feed(p_feed jsonb)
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
      or coalesce(jsonb_typeof(x->'internal_code'),'null') not in ('string','null')
      or coalesce(jsonb_typeof(x->'secondary_barcode'),'null') not in ('string','null')
      or coalesce(jsonb_typeof(x->'master_product_id'),'null') not in ('string','null')
      or not (x ? 'internal_code' and x ? 'secondary_barcode' and x ? 'master_product_id'))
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
  insert into pg_temp.component_feed_items(erp_id,barcode,internal_code,secondary_barcode,master_product_id,name,updated_at)
    select erp_id,nullif(btrim(barcode),''),nullif(btrim(internal_code),''),nullif(btrim(secondary_barcode),''),nullif(btrim(master_product_id),''),name,now()
    from jsonb_to_recordset(p_feed->'items') as x(erp_id text,barcode text,internal_code text,secondary_barcode text,master_product_id text,name text);
  insert into pg_temp.component_feed_warehouses
    select warehouse_id,name,sellable from jsonb_to_recordset(p_feed->'warehouses') as x(warehouse_id text,name text,sellable boolean);
  insert into pg_temp.component_feed_stock
    select erp_id,warehouse_id,quantity from jsonb_to_recordset(p_feed->'stock') as x(erp_id text,warehouse_id text,quantity integer);
  if exists(select 1 from pg_temp.component_feed_stock s
    left join pg_temp.component_feed_items e using(erp_id)
    left join pg_temp.component_feed_warehouses w using(warehouse_id)
    where e.erp_id is null or w.warehouse_id is null)
    then raise exception 'UNKNOWN_COMPONENT_FEED_REFERENCE'; end if;

  update public.erp_items set source_present=false
    where source_present is distinct from false and not exists(select 1 from pg_temp.component_feed_items e where e.erp_id=erp_items.erp_id);
  insert into public.erp_items(erp_id,barcode,internal_code,secondary_barcode,master_product_id,name,source_present)
    select erp_id,barcode,internal_code,secondary_barcode,master_product_id,name,true from pg_temp.component_feed_items where true
    on conflict(erp_id) do update set barcode=excluded.barcode,internal_code=excluded.internal_code,secondary_barcode=excluded.secondary_barcode,master_product_id=excluded.master_product_id,name=excluded.name,source_present=true;
  update public.erp_component_warehouses set sellable=false
    where not exists(select 1 from pg_temp.component_feed_warehouses w where w.warehouse_id=erp_component_warehouses.warehouse_id);
  insert into public.erp_component_warehouses select * from pg_temp.component_feed_warehouses where true
    on conflict(warehouse_id) do update set name=excluded.name,sellable=excluded.sellable;
  -- Remove only inventory absent from the validated full feed; keep item and
  -- warehouse identities, reservations and composition history intact.
  delete from public.erp_component_inventory i
    where not exists(select 1 from pg_temp.component_feed_stock s
      where s.erp_id=i.erp_id and s.warehouse_id=i.warehouse_id);
  insert into public.erp_component_inventory(erp_id,warehouse_id,quantity)
    select erp_id,warehouse_id,quantity from pg_temp.component_feed_stock where true
    on conflict(erp_id,warehouse_id) do update set quantity=excluded.quantity
    where erp_component_inventory.quantity is distinct from excluded.quantity;
  insert into public.erp_component_feed(singleton,captured_at,item_count,warehouse_count,stock_count)
    values(true,v_at,v_items,v_warehouses,v_stock)
    on conflict(singleton) do update set captured_at=excluded.captured_at,imported_at=now(),
      item_count=excluded.item_count,warehouse_count=excluded.warehouse_count,stock_count=excluded.stock_count;
  insert into public.audit_log(entity_type,entity_id,action,field,new_value,changed_by,reason)
    values('integration','component-feed','IMPORT','snapshot',v_at::text,'component-feed','Full physical inventory snapshot; legacy inventory untouched');
  return jsonb_build_object('captured_at',v_at,'items',v_items,'warehouses',v_warehouses,'stock_rows',v_stock);
end;
$$;


-- The operator supplies a verified source capture timestamp, not the local import time.
-- Only postgres (local CLI) is permitted. No browser/API access.
create function public.import_local_erp_source(p_captured_at timestamptz)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  v_feed jsonb;
  v_ids text[] := array['1610050100','1610050200','1610050300','1610050400','1610051100','1610888600','1611050000','1612050000','1612050100','1612050200','1612050300','1612050400'];
  v_sellable text[] := array['1610050100','1610050200','1610050300','1610050400','1610051100','1610888600'];
begin
  if p_captured_at is null or not isfinite(p_captured_at)
    or p_captured_at>now()+interval '5 minutes' then raise exception 'INVALID_SOURCE_CAPTURE_TIME'; end if;
  -- Consistent view of all raw source tables; matches the raw copy lock order.
  lock table public.enza_products,public.enza_warehouses,public.products_prices,public.live_quantities in share mode;
  if not exists(select 1 from public.enza_products) or not exists(select 1 from public.live_quantities)
    then raise exception 'EMPTY_LOCAL_ERP_SOURCE'; end if;
  if (select count(*) from public.enza_warehouses)<>cardinality(v_ids)
    or exists(select 1 from public.enza_warehouses where not(warehouse_id=any(v_ids)))
    then raise exception 'UNEXPECTED_ERP_WAREHOUSES'; end if;
  if exists(select 1 from public.enza_products p left join public.products_prices pr using(product_id) where pr.product_id is null)
    or exists(select 1 from public.products_prices pr left join public.enza_products p using(product_id) where p.product_id is null)
    then raise exception 'INCOMPLETE_ERP_PRICE_SOURCE'; end if;
  if exists(select 1 from public.enza_products where updated_at>p_captured_at)
    or exists(select 1 from public.enza_warehouses where updated_at>p_captured_at)
    or exists(select 1 from public.products_prices where updated_at>p_captured_at)
    or exists(select 1 from public.live_quantities where updated_at>p_captured_at)
    then raise exception 'SOURCE_NEWER_THAN_CAPTURE_TIME'; end if;
  if exists(select 1 from public.live_quantities q
    left join public.enza_products p using(product_id)
    left join public.enza_warehouses w using(warehouse_id)
    where p.product_id is null or w.warehouse_id is null or q.live_qty<0
       or q.live_qty<>trunc(q.live_qty) or q.live_qty>2147483647
       or q.live_qty::text in ('NaN','Infinity','-Infinity'))
    then raise exception 'INVALID_LOCAL_ERP_STOCK'; end if;
  select jsonb_build_object('complete',true,'captured_at',p_captured_at,
    'items',(select jsonb_agg(jsonb_build_object(
      'erp_id',product_id,'barcode',barcode,'internal_code',internal_code,
      'secondary_barcode',secondary_barcode,'master_product_id',master_product_id,
      'name',product_name) order by product_id) from public.enza_products),
    'warehouses',(select jsonb_agg(jsonb_build_object(
      'warehouse_id',warehouse_id,'name',warehouse_name,'sellable',warehouse_id=any(v_sellable))
      order by warehouse_id) from public.enza_warehouses),
    'stock',(select jsonb_agg(jsonb_build_object(
      'erp_id',product_id,'warehouse_id',warehouse_id,'quantity',live_qty::integer)
      order by product_id,warehouse_id) from public.live_quantities)) into v_feed;
  return public.import_component_feed(v_feed);
end;
$$;
revoke all on function public.import_local_erp_source(timestamptz) from public,anon,authenticated,service_role;
commit;
