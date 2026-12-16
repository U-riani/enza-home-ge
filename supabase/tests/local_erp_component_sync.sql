-- Rollback-only regression for missing stock, changed stock and historical identity.
begin;
do $$
declare a text:='source-test-'||gen_random_uuid()::text; b text:='source-test-'||gen_random_uuid()::text;
  w text:='source-test-'||gen_random_uuid()::text; f jsonb; t timestamptz:=now()-interval '1 minute';
begin
  if has_function_privilege('anon','public.import_local_erp_source(timestamptz)','EXECUTE')
    or has_function_privilege('authenticated','public.import_local_erp_source(timestamptz)','EXECUTE')
    or has_function_privilege('service_role','public.import_local_erp_source(timestamptz)','EXECUTE')
    then raise exception 'source bridge access unsafe'; end if;
  delete from public.erp_component_feed where singleton=true;
  f:=jsonb_build_object('complete',true,'captured_at',t,
    'items',jsonb_build_array(
      jsonb_build_object('erp_id',a,'name','A','barcode','0001','internal_code','G','secondary_barcode',null,'master_product_id','M'),
      jsonb_build_object('erp_id',b,'name','B','barcode','0002','internal_code','G','secondary_barcode',null,'master_product_id','M')),
    'warehouses',jsonb_build_array(jsonb_build_object('warehouse_id',w,'name','Test','sellable',true)),
    'stock',jsonb_build_array(jsonb_build_object('erp_id',a,'warehouse_id',w,'quantity',3),jsonb_build_object('erp_id',b,'warehouse_id',w,'quantity',8)));
  perform public.import_component_feed(f);
  f:=jsonb_set(jsonb_set(jsonb_set(f,'{captured_at}',to_jsonb(t+interval '1 second')),'{items}',jsonb_build_array(f->'items'->0)),'{stock}',jsonb_build_array(jsonb_build_object('erp_id',a,'warehouse_id',w,'quantity',1)));
  perform public.import_component_feed(f);
  if not exists(select 1 from public.erp_items where erp_id=b and source_present=false)
    or exists(select 1 from public.erp_component_inventory where erp_id=b)
    or not exists(select 1 from public.erp_component_inventory where erp_id=a and warehouse_id=w and quantity=1)
    or (select count(*) from public.erp_component_inventory)<>1
    then raise exception 'missing/changed inventory reconciliation failed'; end if;
  begin
    perform public.import_component_feed(f);
    raise exception 'stale feed accepted';
  exception when others then if sqlerrm<>'STALE_COMPONENT_FEED' then raise; end if; end;
  raise notice 'Component source reconciliation passed';
end $$;
rollback;
