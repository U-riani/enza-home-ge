-- Secondary Code groups physical ERP components. Artic is independent of website families.
begin;
alter table public.import_rows add column requested_secondary_code text;

-- Exact lookup, fail closed on incomplete or ambiguous source groups.
create function public.resolve_erp_secondary_components(p_code text)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v_count int; v_result jsonb;
begin
  if p_code is null or length(p_code) not between 1 and 200 or p_code<>btrim(p_code) then
    raise exception 'Invalid ERP Secondary Code';
  end if;
  select count(*) into v_count from public.erp_items e where e.secondary_barcode=p_code;
  if v_count=0 then raise exception 'No ERP components found for Secondary Code'; end if;
  if v_count>100 then raise exception 'Secondary Code has more than 100 components'; end if;
  if exists(select 1 from public.erp_items e where e.secondary_barcode=p_code and (
    e.source_present is distinct from true or e.barcode is null or length(e.barcode) not between 1 and 200 or e.barcode<>btrim(e.barcode)
    or (select count(*) from public.erp_items x where x.barcode=e.barcode and x.source_present is true)<>1
  )) then raise exception 'Secondary Code contains absent, unverified, missing or ambiguous component barcodes'; end if;
  select jsonb_agg(jsonb_build_object('erp_id',e.erp_id,'barcode',e.barcode,'name',e.name,
    'internal_code',e.internal_code,'secondary_barcode',e.secondary_barcode,'master_product_id',e.master_product_id,
    'source_present',e.source_present,'required_quantity',1) order by e.erp_id) into v_result
  from public.erp_items e where e.secondary_barcode=p_code;
  return v_result;
end $$;
revoke all on function public.resolve_erp_secondary_components(text) from public,anon,authenticated,service_role;
grant execute on function public.resolve_erp_secondary_components(text) to service_role;

create or replace function public.master_composition_import_plan(p_batch uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare r record; v_artic text; v_family text; v_bad text; v_input jsonb; v_secondary jsonb; v_plan jsonb:='[]'::jsonb; v_components jsonb;
  v_before jsonb; v_requested jsonb; v_current jsonb; v_changed boolean;
begin
  for r in
    select i.*,p.id as existing_id,p.sku as existing_sku,p.artic as existing_artic,
      p.is_visible as existing_visible,p.variant_group as existing_family
    from public.import_rows i left join public.products p on p.barcode=i.barcode
    where i.batch_id=p_batch and i.status in ('created','updated','unchanged') order by i.row_number,i.id
  loop
    v_artic:=coalesce(r.artic,r.existing_artic);
    v_family:=coalesce(r.variant_group,r.existing_family);
    v_input:=r.requested_components;
    v_secondary:=null;
    if r.requested_secondary_code is not null then
      if r.grouping_code is distinct from r.requested_secondary_code then
        raise exception 'ERP_SECONDARY_INVALID: row %: Secondary Code differs from grouping code',r.row_number;
      end if;
      begin
        v_secondary:=public.resolve_erp_secondary_components(r.requested_secondary_code);
      exception when others then
        raise exception 'ERP_SECONDARY_INVALID: row %: %',r.row_number,sqlerrm;
      end;
      if jsonb_array_length(v_input)=0 then v_input:=v_secondary; end if;
    end if;
    if r.is_visible is true and (
      jsonb_array_length(v_input)>0
      or exists(select 1 from public.product_component_drafts c where c.product_id=r.existing_id)
      or exists(select 1 from public.product_composition_versions c where c.product_id=r.existing_id)
    ) then raise exception 'COMPOSITION_PUBLICATION_NOT_ENABLED: %',r.barcode; end if;
    if jsonb_array_length(v_input)=0 then continue; end if;
    if r.is_visible is true or (r.existing_visible is true and r.is_visible is distinct from false) then
      raise exception 'COMPOSITION_REQUIRES_HIDDEN_PRODUCT: %',r.barcode;
    end if;
    -- The requested list must be a full, explicitly quantified BOM. Exact text
    -- match only; ambiguous, absent or unverified is rejected. Artic is informational.
    if exists(select 1 from jsonb_array_elements(v_input) x
      where jsonb_typeof(x) is distinct from 'object'
        or jsonb_typeof(x->'barcode') is distinct from 'string'
        or length(x->>'barcode') not between 1 and 200 or x->>'barcode'<>btrim(x->>'barcode')
        or x->>'barcode'=r.barcode
        or jsonb_typeof(x->'required_quantity') is distinct from 'number'
        or coalesce(x->>'required_quantity','') !~ '^[1-9][0-9]{0,4}$'
    ) then
      if r.requested_secondary_code is not null and jsonb_array_length(r.requested_components)=0 then raise exception 'ERP_SECONDARY_INVALID: row %: ERP component conflicts with the commercial barcode',r.row_number; end if;
      raise exception 'INVALID_COMPOSITION_COMPONENT: %',r.barcode;
    end if;
    if exists(select 1 from jsonb_array_elements(v_input) x where (x->>'required_quantity')::numeric>10000)
      or (select count(distinct x->>'barcode') from jsonb_array_elements(v_input) x)<>jsonb_array_length(v_input)
      then raise exception 'INVALID_COMPOSITION_QUANTITY_OR_DUPLICATE: %',r.barcode; end if;
    select x->>'barcode' into v_bad from jsonb_array_elements(v_input) x
      where (select count(*) from public.erp_items e where e.barcode=x->>'barcode' and e.source_present is true)<>1
      order by x->>'barcode' limit 1;
    if found then raise exception 'ERP_COMPONENT_NOT_VERIFIED: component % for variant % (missing, ambiguous or absent in ERP)',v_bad,r.barcode; end if;
    if exists(select 1 from jsonb_array_elements(v_input) x join public.import_rows i on i.barcode=x->>'barcode'
      where i.batch_id=p_batch and i.status in ('created','updated','unchanged')) then
      if r.requested_secondary_code is not null and jsonb_array_length(r.requested_components)=0 then raise exception 'ERP_SECONDARY_INVALID: row %: Group component is also a commercial barcode in this import',r.row_number; end if;
      raise exception 'COMPONENT_ALSO_IN_COMMERCIAL_IMPORT: %',r.barcode;
    end if;
    if exists(select 1 from jsonb_array_elements(v_input) x join public.products p on p.barcode=x->>'barcode'
      where p.is_visible and p.is_active) then
      if r.requested_secondary_code is not null and jsonb_array_length(r.requested_components)=0 then raise exception 'ERP_SECONDARY_INVALID: row %: Group component is already an active visible commercial product',r.row_number; end if;
      raise exception 'COMPONENT_ALREADY_VISIBLE_AS_PRODUCT: %',r.barcode;
    end if;
    select jsonb_agg(jsonb_build_object('erp_id',e.erp_id,'barcode',e.barcode,'name',e.name,
      'required_quantity',(x->>'required_quantity')::int,'internal_code',e.internal_code,
      'artic_mismatch',false,'secondary_barcode',e.secondary_barcode) order by e.erp_id)
      into v_components from jsonb_array_elements(v_input) x
      join public.erp_items e on e.barcode=x->>'barcode' and e.source_present is true;
    v_before:=case when r.existing_id is null then null else public.get_component_draft(r.existing_sku) end;
    select coalesce(jsonb_agg(jsonb_build_array(x->>'erp_id',(x->>'required_quantity')::int) order by x->>'erp_id'),'[]'::jsonb)
      into v_requested from jsonb_array_elements(v_components) x;
    select coalesce(jsonb_agg(jsonb_build_array(x->>'erp_id',(x->>'required_quantity')::int) order by x->>'erp_id'),'[]'::jsonb)
      into v_current from jsonb_array_elements(coalesce(v_before->'components','[]'::jsonb)) x;
    v_changed:=v_current is distinct from v_requested;
    v_plan:=v_plan||jsonb_build_array(jsonb_build_object('barcode',r.barcode,'artic',v_artic,
      'product_id',r.existing_id,'variant_group',v_family,'before',v_before,
      'secondary_code',r.requested_secondary_code,'source',case when r.requested_secondary_code is not null and jsonb_array_length(r.requested_components)=0 then 'secondary' else 'explicit' end,'components',v_components,'changed',v_changed));
  end loop;
  return v_plan;
end $$;

create or replace function public.preview_composition_master(p_batch uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_counts jsonb; v_plan jsonb;
begin
  -- Legacy preview obtains the batch lock first, then the products lock.
  v_counts:=public.preview_barcode_master(p_batch);
  lock table public.erp_items in share mode;
  -- Refuse a composition if its commercial row was invalid; never apply a
  -- partial BOM or hide an invalid composition behind skipped rows.
  if exists(select 1 from public.import_rows where batch_id=p_batch and (jsonb_array_length(requested_components)>0 or requested_secondary_code is not null)
    and status not in ('created','updated','unchanged')) then raise exception 'INVALID_COMPOSITION_PRODUCT_ROW'; end if;
  v_plan:=public.master_composition_import_plan(p_batch);
  update public.import_batches set composition_import_plan=v_plan where id=p_batch;
  return v_counts||jsonb_build_object('compositions',v_plan);
end $$;


-- Pending previews must be rebuilt; no existing product data changes.
update public.import_batches set composition_import_plan=null where status='STAGED';
commit;
