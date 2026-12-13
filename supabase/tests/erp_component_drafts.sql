-- Run against a disposable local Supabase PostgreSQL database after 0043.
-- Everything is rolled back. No existing product is selected or modified.
begin;
do $$
declare
  v_suffix text := replace(gen_random_uuid()::text,'-','');
  v_sku text := 'erp-test-' || v_suffix;
  v_first text := 'erp-test-first-' || v_suffix;
  v_second text := 'erp-test-second-' || v_suffix;
  v_code text := '000' || v_suffix;
  v_id uuid;
  v_result jsonb;
begin
  if has_function_privilege('anon','public.save_component_draft(text,integer,jsonb,text)','EXECUTE')
    or has_function_privilege('authenticated','public.save_component_draft(text,integer,jsonb,text)','EXECUTE')
    or has_function_privilege('anon','public.search_erp_items(text)','EXECUTE')
    or has_function_privilege('authenticated','public.get_component_draft(text)','EXECUTE')
    or has_table_privilege('anon','public.erp_items','SELECT')
    or has_table_privilege('authenticated','public.product_component_drafts','SELECT') then
    raise exception 'draft data exposed to non-staff database role';
  end if;
  if not has_function_privilege('service_role','public.save_component_draft(text,integer,jsonb,text)','EXECUTE') then
    raise exception 'missing service role grant';
  end if;
  insert into public.products(slug,sku,name_ka,is_visible,is_active)
    values(v_sku,v_sku,'Synthetic ERP mapping test',false,false)
    returning id into v_id;
  insert into public.erp_items(erp_id,barcode,internal_code,secondary_barcode,name)
    values(v_first,v_code,'test-article-'||v_suffix,'test-inner-'||v_suffix,'First part'),
          (v_second,v_code,'test-article-'||v_suffix,null,'Second part');
  if (select count(*) from public.search_erp_items(v_code)) <> 2
    or (select count(*) from public.search_erp_items('test-article-'||v_suffix)) <> 2
    or (select count(*) from public.search_erp_items('test-inner-'||v_suffix)) <> 1 then
    raise exception 'identifier lookup did not preserve ambiguous or exact matches';
  end if;
  if (select count(*) from public.search_erp_group('internal_code','test-article-'||v_suffix)) <> 2
    or (select count(*) from public.search_erp_group('secondary_barcode','test-inner-'||v_suffix)) <> 1
    or (select count(*) from public.search_erp_group('internal_code','')) <> 0
    or has_function_privilege('anon','public.search_erp_group(text,text)','EXECUTE')
    then raise exception 'group search failed'; end if;
  v_result := public.get_component_draft(v_sku);
  if (v_result->>'revision')::int <> 0 or jsonb_array_length(v_result->'components') <> 0 then
    raise exception 'incorrect empty draft';
  end if;
  v_result := public.save_component_draft(v_sku,0,jsonb_build_array(
    jsonb_build_object('erp_id',v_first,'required_quantity',1),
    jsonb_build_object('erp_id',v_second,'required_quantity',4)),'local-test');
  if (v_result->>'revision')::int <> 1 or jsonb_array_length(v_result->'components') <> 2 then
    raise exception 'draft save failed';
  end if;
  begin
    perform public.save_component_draft(v_sku,0,'[]'::jsonb,'local-test');
    raise exception 'stale revision unexpectedly accepted';
  exception when others then
    if sqlerrm <> 'MAPPING_CONFLICT' then raise; end if;
  end;
  begin
    perform public.save_component_draft(v_sku,1,jsonb_build_array(
      jsonb_build_object('erp_id',v_first,'required_quantity',0)),'local-test');
    raise exception 'zero quantity unexpectedly accepted';
  exception when others then
    if sqlerrm <> 'INVALID_MAPPING' then raise; end if;
  end;
  if jsonb_array_length(public.get_component_draft(v_sku)->'components') <> 2 then
    raise exception 'failed save modified draft';
  end if;
  if not exists (select 1 from public.audit_log where entity_id=v_id::text and field='erp_mapping_draft') then
    raise exception 'audit entry missing';
  end if;
  if exists (select 1 from public.products where id=v_id and (apex_product_code is not null or is_visible or is_active)) then
    raise exception 'draft changed legacy product';
  end if;
  raise notice 'ERP draft mapping database checks passed';
end;
$$;
rollback;
