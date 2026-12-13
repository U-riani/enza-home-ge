-- Keep legacy development fields; never reinterpret old inner_code.
begin;
alter table public.erp_items
  add column internal_code text,
  add column secondary_barcode text,
  add column master_product_id text,
  add column source_present boolean;
comment on column public.erp_items.erp_id is 'enza_products.product_id, technical physical-item reference';
comment on column public.erp_items.internal_code is 'enza_products.internal_code, proposed article/full-product grouping key';
comment on column public.erp_items.secondary_barcode is 'enza_products.secondary_barcode, optional further grouping';
comment on column public.erp_items.source_present is 'Presence in most recent full component feed; NULL = not yet verified';
comment on column public.erp_items.article_code is 'Legacy development field; not used by new imports';
comment on column public.erp_items.inner_code is 'Legacy development field; not used by new imports';
create index erp_items_internal_code_idx on public.erp_items(internal_code);
create index erp_items_secondary_barcode_idx on public.erp_items(secondary_barcode);
create index erp_items_master_product_id_idx on public.erp_items(master_product_id);
alter table public.order_item_component_allocations
  add column internal_code_at_purchase text,
  add column secondary_barcode_at_purchase text,
  add column master_product_id_at_purchase text;

create or replace function public.search_erp_items(p_query text)
returns setof public.erp_items language sql stable security invoker
set search_path=public,pg_temp as $$
 select * from public.erp_items
 where length(btrim(p_query)) between 1 and 200
 and (erp_id=btrim(p_query) or barcode=btrim(p_query) or internal_code=btrim(p_query)
 or secondary_barcode=btrim(p_query) or master_product_id=btrim(p_query))
 order by erp_id limit 100;
$$;

-- Explicit field-scoped candidates, not an automatically approved BOM.
create function public.search_erp_group(p_field text,p_code text)
returns setof public.erp_items language sql stable security invoker
set search_path=public,pg_temp as $$
 select * from public.erp_items
 where length(btrim(p_code)) between 1 and 200
 and case p_field
   when 'internal_code' then internal_code=btrim(p_code)
   when 'secondary_barcode' then secondary_barcode=btrim(p_code)
   when 'master_product_id' then master_product_id=btrim(p_code)
   else false end
 order by erp_id limit 100;
$$;
create or replace function public.get_component_draft(p_sku text)
returns jsonb language sql stable security invoker
set search_path = public, pg_temp as $$
 select jsonb_build_object(
   'revision', coalesce(d.revision, 0),
   'components', coalesce((
     select jsonb_agg(jsonb_build_object('erp_id', e.erp_id,
       'barcode', e.barcode, 'internal_code', e.internal_code, 'secondary_barcode', e.secondary_barcode,
       'master_product_id', e.master_product_id, 'source_present', e.source_present,
       'name', e.name, 'required_quantity', c.required_quantity) order by e.erp_id)
     from public.product_component_drafts c join public.erp_items e using (erp_id)
     where c.product_id = p.id
   ), '[]'::jsonb))
 from public.products p left join public.product_mapping_drafts d on d.product_id = p.id
 where p.sku = p_sku;
$$;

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

create or replace function public.reserve_component_order(p_order uuid)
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
    if exists(select 1 from public.product_component_drafts c join public.erp_items e using(erp_id)
      where c.product_id=v_line.product_id and e.source_present is distinct from true)
      then raise exception 'COMPONENT_SOURCE_UNVERIFIED: %',v_line.sku_at_purchase; end if;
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
        barcode_at_purchase,internal_code_at_purchase,secondary_barcode_at_purchase,master_product_id_at_purchase,mapping_revision,
        required_per_unit,website_units)
      select v_line.id,e.erp_id,v_loc.warehouse_id,v_loc.name,e.name,e.barcode,e.internal_code,e.secondary_barcode,e.master_product_id,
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

create or replace function public.read_order_component_allocations(p_order uuid)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'order_item_id',oi.id,'sku',oi.sku_at_purchase,'product_name',oi.product_name_at_purchase,
    'erp_id',a.erp_id,'warehouse_id',a.warehouse_id,'warehouse_name',a.warehouse_name_at_purchase,
    'name',a.name_at_purchase,'barcode',a.barcode_at_purchase,'internal_code',a.internal_code_at_purchase,
    'secondary_barcode',a.secondary_barcode_at_purchase,'master_product_id',a.master_product_id_at_purchase,'required_per_unit',a.required_per_unit,
    'website_units',a.website_units,'physical_quantity',a.physical_quantity,
    'mapping_revision',a.mapping_revision
  ) order by oi.id,a.warehouse_id,a.erp_id),'[]'::jsonb)
  from public.order_item_component_allocations a join public.order_items oi on oi.id=a.order_item_id
  where oi.order_id=p_order;
$$;

revoke all on function public.search_erp_group(text,text) from public,anon,authenticated;
grant execute on function public.search_erp_group(text,text) to service_role;
revoke all on function public.reserve_component_order(uuid) from public,anon,authenticated,service_role;
commit;
