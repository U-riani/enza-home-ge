begin;
do $$
declare a text:='browser-'||gen_random_uuid()::text; b text:='browser-'||gen_random_uuid()::text;
  w text:='browser-wh-'||gen_random_uuid()::text; r jsonb;
begin
  if has_function_privilege('anon','public.browse_erp_components(text,text,text,integer)','EXECUTE')
    or has_function_privilege('authenticated','public.read_erp_component_physical_stock(text)','EXECUTE')
    or not has_function_privilege('service_role','public.browse_erp_components(text,text,text,integer)','EXECUTE')
    then raise exception 'ERP browser permissions unsafe'; end if;
  insert into public.erp_items(erp_id,name,barcode,internal_code,source_present) values
    (a,'Literal % name','0001-'||a,a,true),(b,'Other','0002-'||b,a,false);
  r:=public.browse_erp_components(a,'internal_code','all',1);
  if (r->>'total')::int<>2 then raise exception 'Group search failed'; end if;
  r:=public.browse_erp_components('0001-'||a,'barcode','present',1);
  if (r->>'total')::int<>1 or r->'items'->0->>'erp_id'<>a then raise exception 'Exact barcode failed'; end if;
  if (public.browse_erp_components(a,'internal_code','absent',1)->>'total')::int<>1 then raise exception 'Source filter failed'; end if;
  if (public.browse_erp_components(a,'internal_code','all',2)->>'total')::int<>2 or jsonb_array_length(public.browse_erp_components(a,'internal_code','all',2)->'items')<>0 then raise exception 'Pagination failed'; end if;
  insert into public.erp_component_warehouses(warehouse_id,name,sellable) values(w,'Browser fixture',false);
  insert into public.erp_component_inventory(erp_id,warehouse_id,quantity) values(a,w,7),(b,w,9);
  insert into public.erp_component_feed(singleton,captured_at,item_count,warehouse_count,stock_count) values(true,now(),2,1,2)
    on conflict(singleton) do update set captured_at=excluded.captured_at;
  r:=public.read_erp_component_physical_stock(a);
  if jsonb_array_length(r->'warehouses')<>1 or (r->'warehouses'->0->>'quantity')::int<>7 or (r->'warehouses'->0->>'sellable')::boolean then raise exception 'Physical stock failed'; end if;
  if jsonb_array_length(public.read_erp_component_physical_stock(b)->'warehouses')<>0 then raise exception 'Absent item leaked stock'; end if;
  raise notice 'ERP browser exact search, source status, pagination and physical stock checks passed';
end $$;
rollback;
