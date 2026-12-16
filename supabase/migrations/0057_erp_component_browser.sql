-- Phase 3.2.7: read-only admin catalogue and physical stock inspection.
begin;
create function public.browse_erp_components(p_query text,p_field text,p_status text,p_page integer)
returns jsonb language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare v_query text:=btrim(coalesce(p_query,'')); v_result jsonb;
begin
  if length(v_query)>200 or p_field is null or p_field not in ('all','name','erp_id','barcode','internal_code','secondary_barcode','master_product_id')
    or p_status is null or p_status not in ('present','absent','unverified','all')
    or p_page is null or p_page not between 1 and 100000 then raise exception 'INVALID_ERP_BROWSE'; end if;
  with matched as (
    select e.erp_id,e.name,e.barcode,e.internal_code,e.secondary_barcode,e.master_product_id,e.source_present
    from public.erp_items e
    where (case p_status when 'present' then e.source_present is true when 'absent' then e.source_present is false
      when 'unverified' then e.source_present is null else true end)
    and (v_query='' or case p_field
      when 'name' then strpos(lower(e.name),lower(v_query))>0
      when 'erp_id' then e.erp_id=v_query
      when 'barcode' then e.barcode=v_query
      when 'internal_code' then e.internal_code=v_query
      when 'secondary_barcode' then e.secondary_barcode=v_query
      when 'master_product_id' then e.master_product_id=v_query
      else e.erp_id=v_query or e.barcode=v_query or e.internal_code=v_query or e.secondary_barcode=v_query
        or e.master_product_id=v_query or strpos(lower(e.name),lower(v_query))>0 end)
  ), windowed as (
    select * from matched order by erp_id offset ((p_page-1)*25) limit 25
  )
  select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(w) order by w.erp_id) from windowed w),'[]'::jsonb),
    'total',(select count(*) from matched),'page',p_page,'page_size',25,
    'captured_at',(select captured_at from public.erp_component_feed where singleton=true),
    'source_item_count',(select item_count from public.erp_component_feed where singleton=true)) into v_result;
  return v_result;
end $$;

create function public.read_erp_component_physical_stock(p_erp_id text)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select jsonb_build_object('erp_id',e.erp_id,'source_present',e.source_present,
    'captured_at',f.captured_at,
    'warehouses',case when f.captured_at is null or e.source_present is distinct from true then '[]'::jsonb
      else coalesce((select jsonb_agg(jsonb_build_object(
        'warehouse_id',w.warehouse_id,'name',w.name,'sellable',w.sellable,'quantity',i.quantity)
        order by w.sellable desc,w.name,w.warehouse_id)
        from public.erp_component_warehouses w
        join public.erp_component_inventory i on i.warehouse_id=w.warehouse_id and i.erp_id=e.erp_id),'[]'::jsonb) end)
  from public.erp_items e left join public.erp_component_feed f on f.singleton=true
  where e.erp_id=p_erp_id;
$$;
revoke all on function public.browse_erp_components(text,text,text,integer),public.read_erp_component_physical_stock(text) from public,anon,authenticated,service_role;
grant execute on function public.browse_erp_components(text,text,text,integer),public.read_erp_component_physical_stock(text) to service_role;
commit;
