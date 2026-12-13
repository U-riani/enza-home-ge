-- Approved BOM versions are an independent, admin-only planning contract.
-- Existing stock, checkout, draft preview and allocation functions are unchanged.
create table public.product_composition_versions (
  product_id uuid not null references public.products(id) on delete restrict,
  version integer not null check(version>0),
  draft_revision integer not null check(draft_revision>0),
  components jsonb not null check(jsonb_typeof(components)='array' and jsonb_array_length(components) between 1 and 100),
  approved_by text not null check(length(btrim(approved_by))>0),
  approved_at timestamptz not null default clock_timestamp(),
  primary key(product_id,version)
);
alter table public.product_composition_versions enable row level security;
revoke all on public.product_composition_versions from public,anon,authenticated,service_role;
grant select on public.product_composition_versions to service_role;
comment on table public.product_composition_versions is 'Immutable approved ERP composition snapshots; highest version is the latest approval. Not used by checkout or stock until a separate cutover.';

create function public.read_component_review(p_sku text)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select jsonb_build_object(
    'draft',public.get_component_draft(p.sku),
    'approved',(select jsonb_build_object('version',v.version,'draft_revision',v.draft_revision,
      'components',v.components,'approved_by',v.approved_by,'approved_at',v.approved_at)
      from public.product_composition_versions v where v.product_id=p.id order by v.version desc limit 1)
  ) from public.products p where p.sku=p_sku
$$;

create function public.approve_component_composition(p_sku text,p_expected jsonb,p_expected_version integer,p_by text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_product uuid; v_current jsonb; v_components jsonb; v_version integer; v_previous jsonb;
begin
  if p_expected is null or p_expected_version is null or p_expected_version<0
    or nullif(btrim(p_by),'') is null then raise exception 'INVALID_APPROVAL'; end if;
  -- Same product row lock as the draft writer. ERP row locks prevent metadata
  -- edits between comparison and snapshot insertion.
  select id into v_product from public.products where sku=p_sku for update;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
  perform 1 from public.erp_items e join public.product_component_drafts c using(erp_id)
    where c.product_id=v_product order by e.erp_id for share of e;
  v_current:=public.get_component_draft(p_sku);
  select coalesce(max(version),0) into v_version from public.product_composition_versions where product_id=v_product;
  if v_version<>p_expected_version or v_current is distinct from p_expected then
    raise exception 'APPROVAL_CONFLICT: reload saved draft and latest approval';
  end if;
  v_components:=v_current->'components';
  if (v_current->>'revision')::integer<1 or jsonb_array_length(v_components)=0 then
    raise exception 'EMPTY_COMPOSITION';
  end if;
  -- An item-only import is not proof of current ERP source presence.
  if exists(select 1 from jsonb_array_elements(v_components) c
    where c->'source_present' is distinct from 'true'::jsonb) then
    raise exception 'ERP_SOURCE_NOT_VERIFIED';
  end if;
  if exists(select 1 from jsonb_array_elements(v_components) c where nullif(btrim(c->>'barcode'),'') is null) then
    raise exception 'ERP_BARCODE_MISSING';
  end if;
  select components into v_previous from public.product_composition_versions
    where product_id=v_product and version=v_version;
  if v_previous is not distinct from v_components then raise exception 'COMPOSITION_UNCHANGED'; end if;
  insert into public.product_composition_versions(product_id,version,draft_revision,components,approved_by)
    values(v_product,v_version+1,(v_current->>'revision')::int,v_components,p_by);
  insert into public.audit_log(entity_type,entity_id,action,field,old_value,new_value,changed_by,reason)
    values('product',v_product::text,'UPDATE','erp_composition_approval',v_previous::text,
      v_components::text,p_by,'Approved composition version '||(v_version+1)::text||'; planning only');
  return public.read_component_review(p_sku);
end $$;
revoke all on function public.read_component_review(text) from public,anon,authenticated;
revoke all on function public.approve_component_composition(text,jsonb,integer,text) from public,anon,authenticated;
grant execute on function public.read_component_review(text) to service_role;
grant execute on function public.approve_component_composition(text,jsonb,integer,text) to service_role;
