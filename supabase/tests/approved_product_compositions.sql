begin;
do $$
declare
  v_suffix text:=replace(gen_random_uuid()::text,'-','');
  v_sku text:='composition-'||v_suffix;
  v_a text:='composition-a-'||v_suffix;
  v_b text:='composition-b-'||v_suffix;
  v_product uuid;
  v_draft jsonb;
  v_review jsonb;
  v_first jsonb;
begin
  if has_table_privilege('anon','public.product_composition_versions','SELECT')
    or has_table_privilege('authenticated','public.product_composition_versions','SELECT')
    or has_table_privilege('service_role','public.product_composition_versions','INSERT')
    or has_table_privilege('service_role','public.product_composition_versions','UPDATE')
    or has_table_privilege('service_role','public.product_composition_versions','DELETE')
    or has_function_privilege('authenticated','public.approve_component_composition(text,jsonb,integer,text)','EXECUTE')
    or not has_function_privilege('service_role','public.approve_component_composition(text,jsonb,integer,text)','EXECUTE')
  then raise exception 'Incorrect composition access'; end if;
  insert into public.products(sku,slug,name_ka,is_visible,is_active)
    values(v_sku,v_sku,'Composition regression',false,true) returning id into v_product;
  insert into public.erp_items(erp_id,barcode,internal_code,name,source_present) values
    (v_a,'0001-'||v_suffix,'group-'||v_suffix,'Tabletop',true),
    (v_b,null,'group-'||v_suffix,'Leg',null);
  v_draft:=public.get_component_draft(v_sku);
  begin
    perform public.approve_component_composition(v_sku,v_draft,0,'test');
    raise exception 'Expected empty rejection';
  exception when others then
    if sqlerrm<>'EMPTY_COMPOSITION' then raise; end if;
  end;
  v_draft:=public.save_component_draft(v_sku,0,jsonb_build_array(
    jsonb_build_object('erp_id',v_a,'required_quantity',1),
    jsonb_build_object('erp_id',v_b,'required_quantity',2)),'test');
  begin
    perform public.approve_component_composition(v_sku,v_draft,0,'test');
    raise exception 'Expected unverified rejection';
  exception when others then
    if sqlerrm<>'ERP_SOURCE_NOT_VERIFIED' then raise; end if;
  end;
  update public.erp_items set source_present=true where erp_id=v_b;
  v_draft:=public.get_component_draft(v_sku);
  begin
    perform public.approve_component_composition(v_sku,v_draft,0,'test');
    raise exception 'Expected missing barcode rejection';
  exception when others then
    if sqlerrm<>'ERP_BARCODE_MISSING' then raise; end if;
  end;
  update public.erp_items set barcode='0002-'||v_suffix where erp_id=v_b;
  begin
    perform public.approve_component_composition(v_sku,v_draft,0,'test');
    raise exception 'Expected stale ERP metadata rejection';
  exception when others then
    if sqlerrm not like 'APPROVAL_CONFLICT:%' then raise; end if;
  end;
  v_draft:=public.get_component_draft(v_sku);
  v_review:=public.approve_component_composition(v_sku,v_draft,0,'test');
  v_first:=v_review->'approved';
  if (v_first->>'version')::int<>1 or v_first->'components' is distinct from v_draft->'components' then
    raise exception 'First approval failed';
  end if;
  begin
    perform public.approve_component_composition(v_sku,v_draft,1,'test');
    raise exception 'Expected unchanged rejection';
  exception when others then
    if sqlerrm<>'COMPOSITION_UNCHANGED' then raise; end if;
  end;
  v_draft:=public.save_component_draft(v_sku,1,jsonb_build_array(
    jsonb_build_object('erp_id',v_a,'required_quantity',1),
    jsonb_build_object('erp_id',v_b,'required_quantity',4)),'test');
  if public.read_component_review(v_sku)->'approved' is distinct from v_first then raise exception 'Draft changed approved composition'; end if;
  begin
    perform public.approve_component_composition(v_sku,v_draft,0,'test');
    raise exception 'Expected stale approval rejection';
  exception when others then
    if sqlerrm not like 'APPROVAL_CONFLICT:%' then raise; end if;
  end;
  v_review:=public.approve_component_composition(v_sku,v_draft,1,'test');
  if (v_review->'approved'->>'version')::int<>2 or (select count(*) from public.product_composition_versions where product_id=v_product)<>2
    or not exists(select 1 from public.product_composition_versions where product_id=v_product and version=1 and components=v_first->'components') then
    raise exception 'Version history not preserved';
  end if;
  update public.erp_items set barcode='changed-'||v_suffix,source_present=false where erp_id=v_b;
  if public.read_component_review(v_sku)->'approved' is distinct from v_review->'approved' then raise exception 'ERP refresh rewrote approved version'; end if;
  if not exists(select 1 from public.products where id=v_product and not is_visible and is_active and apex_product_code is null)
    or (select count(*) from public.audit_log where entity_id=v_product::text and field='erp_composition_approval')<>2
    then raise exception 'Legacy product or audit invariant failed'; end if;
  raise notice 'Approved ERP composition versions, validation, immutable snapshots, stale approval and access checks passed.';
end $$;
rollback;
