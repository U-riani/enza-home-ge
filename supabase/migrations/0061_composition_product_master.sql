-- Phase 3.3.5A.1: group commercial products before staging, resolve ERP components
-- server-side, and save only a draft in the same transaction as Product Master.
begin;
alter table public.import_rows add column requested_components jsonb not null default '[]'::jsonb
  check(jsonb_typeof(requested_components)='array' and jsonb_array_length(requested_components)<=100);
alter table public.import_batches add column composition_import_plan jsonb;

-- Called under the product and ERP table locks, before preview and again before apply.
create function public.master_composition_import_plan(p_batch uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare r record; v_artic text; v_other text; v_plan jsonb:='[]'::jsonb; v_components jsonb;
  v_before jsonb; v_requested jsonb; v_current jsonb; v_changed boolean;
begin
  -- Effective Artic includes a preserved existing code when the import cell is blank.
  if exists(
    select 1 from public.import_rows i left join public.products p on p.barcode=i.barcode
    where i.batch_id=p_batch and i.status in ('created','updated','unchanged')
      and coalesce(i.artic,p.artic) is not null
    group by coalesce(i.artic,p.artic) having count(*)>1
  ) then raise exception 'ARTIC_MULTIPLE_COMMERCIAL_PRODUCTS: one Artic requires one commercial barcode'; end if;
  for r in
    select i.*,p.id as existing_id,p.sku as existing_sku,p.artic as existing_artic,
      p.is_visible as existing_visible
    from public.import_rows i left join public.products p on p.barcode=i.barcode
    where i.batch_id=p_batch and i.status in ('created','updated','unchanged') order by i.row_number,i.id
  loop
    v_artic:=coalesce(r.artic,r.existing_artic);
    if v_artic is not null then
      select p.barcode into v_other from public.products p
        where p.artic=v_artic and p.id is distinct from r.existing_id limit 1;
      if found then raise exception 'ARTIC_ALREADY_ASSIGNED: %. Review existing products before importing %.',v_artic,r.barcode; end if;
    end if;
    if r.is_visible is true and (
      jsonb_array_length(r.requested_components)>0
      or exists(select 1 from public.product_component_drafts c where c.product_id=r.existing_id)
      or exists(select 1 from public.product_composition_versions c where c.product_id=r.existing_id)
    ) then raise exception 'COMPOSITION_PUBLICATION_NOT_ENABLED: %',r.barcode; end if;
    if jsonb_array_length(r.requested_components)=0 then continue; end if;
    if r.artic is null or r.is_visible is true or (r.existing_visible is true and r.is_visible is distinct from false) then
      raise exception 'COMPOSITION_REQUIRES_ARTIC_AND_HIDDEN_PRODUCT: %',r.barcode;
    end if;
    -- The requested list must be a full, explicitly quantified BOM. Exact text
    -- match only; ambiguous, absent, unverified or different Artic is rejected.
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
    if exists(select 1 from jsonb_array_elements(r.requested_components) x
      where (select count(*) from public.erp_items e where e.barcode=x->>'barcode' and e.source_present is true)<>1
        or not exists(select 1 from public.erp_items e where e.barcode=x->>'barcode' and e.source_present is true and e.internal_code=r.artic))
      then raise exception 'ERP_COMPONENT_NOT_VERIFIED_OR_ARTIC_MISMATCH: %',r.barcode; end if;
    if exists(select 1 from jsonb_array_elements(r.requested_components) x join public.import_rows i on i.barcode=x->>'barcode'
      where i.batch_id=p_batch and i.status in ('created','updated','unchanged')) then raise exception 'COMPONENT_ALSO_IN_COMMERCIAL_IMPORT: %',r.barcode; end if;
    if exists(select 1 from jsonb_array_elements(r.requested_components) x join public.products p on p.barcode=x->>'barcode'
      where p.is_visible and p.is_active) then raise exception 'COMPONENT_ALREADY_VISIBLE_AS_PRODUCT: %',r.barcode; end if;
    select jsonb_agg(jsonb_build_object('erp_id',e.erp_id,'barcode',e.barcode,'name',e.name,
      'required_quantity',(x->>'required_quantity')::int) order by e.erp_id)
      into v_components from jsonb_array_elements(r.requested_components) x
      join public.erp_items e on e.barcode=x->>'barcode' and e.source_present is true;
    v_before:=case when r.existing_id is null then null else public.get_component_draft(r.existing_sku) end;
    select coalesce(jsonb_agg(jsonb_build_array(x->>'erp_id',(x->>'required_quantity')::int) order by x->>'erp_id'),'[]'::jsonb)
      into v_requested from jsonb_array_elements(v_components) x;
    select coalesce(jsonb_agg(jsonb_build_array(x->>'erp_id',(x->>'required_quantity')::int) order by x->>'erp_id'),'[]'::jsonb)
      into v_current from jsonb_array_elements(coalesce(v_before->'components','[]'::jsonb)) x;
    v_changed:=v_current is distinct from v_requested;
    v_plan:=v_plan||jsonb_build_array(jsonb_build_object('barcode',r.barcode,'artic',r.artic,
      'product_id',r.existing_id,'before',v_before,'components',v_components,'changed',v_changed));
  end loop;
  return v_plan;
end $$;

create function public.preview_composition_master(p_batch uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_counts jsonb; v_plan jsonb;
begin
  -- Legacy preview obtains the batch lock first, then the products lock.
  v_counts:=public.preview_barcode_master(p_batch);
  lock table public.erp_items in share mode;
  -- Refuse a composition if its commercial row was invalid; never apply a
  -- partial BOM or hide an invalid composition behind skipped rows.
  if exists(select 1 from public.import_rows where batch_id=p_batch and jsonb_array_length(requested_components)>0
    and status not in ('created','updated','unchanged')) then raise exception 'INVALID_COMPOSITION_PRODUCT_ROW'; end if;
  v_plan:=public.master_composition_import_plan(p_batch);
  update public.import_batches set composition_import_plan=v_plan where id=p_batch;
  return v_counts||jsonb_build_object('compositions',v_plan);
end $$;

create function public.apply_composition_master(p_batch uuid,p_by text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_plan jsonb; v_result jsonb; c jsonb; v_sku text; v_count int:=0;
begin
  select composition_import_plan into v_plan from public.import_batches where id=p_batch and status='STAGED' for update;
  if v_plan is null then raise exception 'COMPOSITION_BATCH_NOT_PREVIEWED'; end if;
  lock table public.products in share row exclusive mode;
  lock table public.erp_items in share mode;
  if v_plan is distinct from public.master_composition_import_plan(p_batch) then
    raise exception 'COMPOSITION_PLAN_CHANGED: cancel and preview again';
  end if;
  v_result:=public.apply_barcode_master(p_batch,p_by);
  for c in select value from jsonb_array_elements(v_plan) where (value->>'changed')::boolean loop
    select sku into strict v_sku from public.products where barcode=c->>'barcode';
    perform public.save_component_draft(v_sku,coalesce((c->'before'->>'revision')::int,0),c->'components',p_by);
    v_count:=v_count+1;
  end loop;
  return v_result||jsonb_build_object('drafts_saved',v_count);
end $$;
revoke all on function public.master_composition_import_plan(uuid),public.preview_composition_master(uuid),public.apply_composition_master(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.preview_composition_master(uuid),public.apply_composition_master(uuid,text) to service_role;
-- Only the new service-role entrypoints may start/apply new Product Master imports.
revoke execute on function public.preview_barcode_master(uuid),public.apply_barcode_master(uuid,text) from service_role;
commit;
