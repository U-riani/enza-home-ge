-- Product families reuse variant_group; ERP Artic is a review hint, not a required match.
begin;
create or replace function public.master_composition_import_plan(p_batch uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare r record; v_artic text; v_family text; v_other text; v_bad text; v_plan jsonb:='[]'::jsonb; v_components jsonb;
  v_before jsonb; v_requested jsonb; v_current jsonb; v_changed boolean;
begin
  -- Shared Artic is allowed only inside one explicitly named website family.
  if exists(
    with effective as (
      select coalesce(i.artic,p.artic) as artic,coalesce(i.variant_group,p.variant_group) as family
      from public.import_rows i left join public.products p on p.barcode=i.barcode
      where i.batch_id=p_batch and i.status in ('created','updated','unchanged')
    )
    select 1 from effective where artic is not null group by artic
    having count(*)>1 and (count(family)<>count(*) or count(distinct family)<>1)
  ) then raise exception 'ARTIC_MULTIPLE_FAMILIES: shared Artic requires one variant group'; end if;
  for r in
    select i.*,p.id as existing_id,p.sku as existing_sku,p.artic as existing_artic,
      p.is_visible as existing_visible,p.variant_group as existing_family
    from public.import_rows i left join public.products p on p.barcode=i.barcode
    where i.batch_id=p_batch and i.status in ('created','updated','unchanged') order by i.row_number,i.id
  loop
    v_artic:=coalesce(r.artic,r.existing_artic);
    v_family:=coalesce(r.variant_group,r.existing_family);
    if v_artic is not null then
      select p.barcode into v_other from public.products p
        where p.artic=v_artic and p.id is distinct from r.existing_id
          and (v_family is null or p.variant_group is distinct from v_family)
          and not exists(select 1 from public.import_rows i where i.batch_id=p_batch and i.barcode=p.barcode
            and i.status in ('created','updated','unchanged') and coalesce(i.variant_group,p.variant_group)=v_family)
        limit 1;
      if found then raise exception 'ARTIC_ALREADY_ASSIGNED: %. Assign the same explicit variant group or review existing products before importing %.',v_artic,r.barcode; end if;
    end if;
    if r.is_visible is true and (
      jsonb_array_length(r.requested_components)>0
      or exists(select 1 from public.product_component_drafts c where c.product_id=r.existing_id)
      or exists(select 1 from public.product_composition_versions c where c.product_id=r.existing_id)
    ) then raise exception 'COMPOSITION_PUBLICATION_NOT_ENABLED: %',r.barcode; end if;
    if jsonb_array_length(r.requested_components)=0 then continue; end if;
    if r.is_visible is true or (r.existing_visible is true and r.is_visible is distinct from false) then
      raise exception 'COMPOSITION_REQUIRES_HIDDEN_PRODUCT: %',r.barcode;
    end if;
    -- The requested list must be a full, explicitly quantified BOM. Exact text
    -- match only; ambiguous, absent or unverified is rejected. Different ERP Artic is shown for review.
    if exists(select 1 from jsonb_array_elements(r.requested_components) x
      where jsonb_typeof(x) is distinct from 'object'
        or jsonb_typeof(x->'barcode') is distinct from 'string'
        or length(x->>'barcode') not between 1 and 200 or x->>'barcode'<>btrim(x->>'barcode')
        or x->>'barcode'=r.barcode
        or jsonb_typeof(x->'required_quantity') is distinct from 'number'
        or coalesce(x->>'required_quantity','') !~ '^[1-9][0-9]{0,4}$'
    ) then raise exception 'INVALID_COMPOSITION_COMPONENT: %',r.barcode; end if;
    if exists(select 1 from jsonb_array_elements(r.requested_components) x where (x->>'required_quantity')::numeric>10000)
      or (select count(distinct x->>'barcode') from jsonb_array_elements(r.requested_components) x)<>jsonb_array_length(r.requested_components)
      then raise exception 'INVALID_COMPOSITION_QUANTITY_OR_DUPLICATE: %',r.barcode; end if;
    select x->>'barcode' into v_bad from jsonb_array_elements(r.requested_components) x
      where (select count(*) from public.erp_items e where e.barcode=x->>'barcode' and e.source_present is true)<>1
      order by x->>'barcode' limit 1;
    if found then raise exception 'ERP_COMPONENT_NOT_VERIFIED: component % for variant % (missing, ambiguous or absent in ERP)',v_bad,r.barcode; end if;
    if exists(select 1 from jsonb_array_elements(r.requested_components) x join public.import_rows i on i.barcode=x->>'barcode'
      where i.batch_id=p_batch and i.status in ('created','updated','unchanged')) then raise exception 'COMPONENT_ALSO_IN_COMMERCIAL_IMPORT: %',r.barcode; end if;
    if exists(select 1 from jsonb_array_elements(r.requested_components) x join public.products p on p.barcode=x->>'barcode'
      where p.is_visible and p.is_active) then raise exception 'COMPONENT_ALREADY_VISIBLE_AS_PRODUCT: %',r.barcode; end if;
    select jsonb_agg(jsonb_build_object('erp_id',e.erp_id,'barcode',e.barcode,'name',e.name,
      'required_quantity',(x->>'required_quantity')::int,'internal_code',e.internal_code,
      'artic_mismatch',v_artic is not null and e.internal_code is distinct from v_artic) order by e.erp_id)
      into v_components from jsonb_array_elements(r.requested_components) x
      join public.erp_items e on e.barcode=x->>'barcode' and e.source_present is true;
    v_before:=case when r.existing_id is null then null else public.get_component_draft(r.existing_sku) end;
    select coalesce(jsonb_agg(jsonb_build_array(x->>'erp_id',(x->>'required_quantity')::int) order by x->>'erp_id'),'[]'::jsonb)
      into v_requested from jsonb_array_elements(v_components) x;
    select coalesce(jsonb_agg(jsonb_build_array(x->>'erp_id',(x->>'required_quantity')::int) order by x->>'erp_id'),'[]'::jsonb)
      into v_current from jsonb_array_elements(coalesce(v_before->'components','[]'::jsonb)) x;
    v_changed:=v_current is distinct from v_requested;
    v_plan:=v_plan||jsonb_build_array(jsonb_build_object('barcode',r.barcode,'artic',v_artic,
      'product_id',r.existing_id,'variant_group',v_family,'before',v_before,'components',v_components,'changed',v_changed));
  end loop;
  return v_plan;
end $$;

commit;
