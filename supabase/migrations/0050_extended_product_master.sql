
-- Expand Product Master without changing older standalone import RPCs.
alter table public.import_rows
  add column name_en text,
  add column subtitle_en text,
  add column description_en text,
  add column colour_en text,
  add column collection text,
  add column size text,
  add column variant_group text,
  add column badge_ka text,
  add column badge_en text;
alter table public.import_batches add column extended_field_plan jsonb;

-- Snapshot supplied additional fields only, to prevent overwriting newer edits.
create function public.master_extended_field_plan(p_batch uuid)
returns jsonb language sql security definer set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_array(r.id,p.id,f.field,f.old_value,f.new_value) order by r.id,f.field),'[]'::jsonb)
  from public.import_rows r left join public.products p on p.sku=r.sku
  cross join lateral (values
      ('name_en',p.name_en,r.name_en),
      ('subtitle_en',p.subtitle_en,r.subtitle_en),
      ('description_en',p.description_en,r.description_en),
      ('colour_en',p.colour_en,r.colour_en),
      ('collection',p.collection,r.collection),
      ('size',p.size,r.size),
      ('variant_group',p.variant_group,r.variant_group),
      ('badge_ka',p.badge_ka,r.badge_ka),
      ('badge_en',p.badge_en,r.badge_en)
  ) f(field,old_value,new_value)
  where r.batch_id=p_batch and r.status in ('created','updated','unchanged') and f.new_value is not null
$$;

create function public.preview_extended_master(p_batch uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_counts jsonb;
begin
  perform public.preview_product_master(p_batch);
  -- Blank means preserve; do not truncate identifiers or new text fields.
  update public.import_rows r set
    name_en=nullif(btrim(name_en),''),
    subtitle_en=nullif(btrim(subtitle_en),''),
    description_en=nullif(btrim(description_en),''),
    colour_en=nullif(btrim(colour_en),''),
    collection=nullif(btrim(collection),''),
    size=nullif(btrim(size),''),
    variant_group=nullif(btrim(variant_group),''),
    badge_ka=nullif(btrim(badge_ka),''),
    badge_en=nullif(btrim(badge_en),'')
  where r.batch_id=p_batch;
  update public.import_rows r set status='invalid', message=case
    when length(r.sku)>60 then 'SKU exceeds 60 characters'
    when r.status='created' and nullif(btrim(r.name_ka),'') is null then 'New product requires Georgian name'
    when r.variant_group is not null and length(r.variant_group)<2 then 'Variant group requires at least 2 characters'
    else 'Extended field exceeds allowed length' end
  where r.batch_id=p_batch and r.status in ('created','updated','unchanged') and (
    length(r.sku)>60 or (r.status='created' and nullif(btrim(r.name_ka),'') is null)
    or (r.variant_group is not null and length(r.variant_group)<2)
    or length(r.name_en)>200 or length(r.subtitle_en)>300 or length(r.description_en)>4000 or length(r.colour_en)>120 or length(r.collection)>120 or length(r.size)>120 or length(r.variant_group)>80 or length(r.badge_ka)>40 or length(r.badge_en)>40
  );
  update public.import_rows r set status='updated'
  from public.products p
  where r.batch_id=p_batch and r.status='unchanged' and p.sku=r.sku and (
    (r.name_en is not null and r.name_en is distinct from p.name_en)
    or (r.subtitle_en is not null and r.subtitle_en is distinct from p.subtitle_en)
    or (r.description_en is not null and r.description_en is distinct from p.description_en)
    or (r.colour_en is not null and r.colour_en is distinct from p.colour_en)
    or (r.collection is not null and r.collection is distinct from p.collection)
    or (r.size is not null and r.size is distinct from p.size)
    or (r.variant_group is not null and r.variant_group is distinct from p.variant_group)
    or (r.badge_ka is not null and r.badge_ka is distinct from p.badge_ka)
    or (r.badge_en is not null and r.badge_en is distinct from p.badge_en)
  );
  select jsonb_build_object('total',count(*),'created',count(*) filter(where status='created'),
    'updated',count(*) filter(where status='updated'),'unchanged',count(*) filter(where status='unchanged'),
    'invalid',count(*) filter(where status='invalid'),'duplicate',count(*) filter(where status='duplicate'))
  into v_counts from public.import_rows where batch_id=p_batch;
  update public.import_batches set rows_total=(v_counts->>'total')::int,
    rows_created=(v_counts->>'created')::int,rows_updated=(v_counts->>'updated')::int,
    rows_unchanged=(v_counts->>'unchanged')::int,rows_invalid=(v_counts->>'invalid')::int,
    rows_duplicate=(v_counts->>'duplicate')::int,extended_field_plan=public.master_extended_field_plan(p_batch)
  where id=p_batch;
  return v_counts;
end $$;

create function public.apply_extended_master(p_batch uuid,p_by text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_result jsonb; v_plan jsonb;
begin
  select extended_field_plan into v_plan from public.import_batches where id=p_batch;
  if v_plan is null or v_plan is distinct from public.master_extended_field_plan(p_batch) then
    raise exception 'EXTENDED_PRODUCT_PLAN_CHANGED: cancel and preview again';
  end if;
  v_result:=public.apply_product_master(p_batch,p_by);
  -- Audit old and new values, including newly created products.
  insert into public.audit_log(entity_type,entity_id,action,field,old_value,new_value,changed_by,reason)
  select 'product',p.id::text,'IMPORT',f.field,f.old_value,f.new_value,p_by,'Product Master extended fields'
  from public.import_rows r join public.products p on p.sku=r.sku
  cross join lateral (values
      ('name_en',p.name_en,r.name_en),
      ('subtitle_en',p.subtitle_en,r.subtitle_en),
      ('description_en',p.description_en,r.description_en),
      ('colour_en',p.colour_en,r.colour_en),
      ('collection',p.collection,r.collection),
      ('size',p.size,r.size),
      ('variant_group',p.variant_group,r.variant_group),
      ('badge_ka',p.badge_ka,r.badge_ka),
      ('badge_en',p.badge_en,r.badge_en)
  ) f(field,old_value,new_value)
  where r.batch_id=p_batch and r.status in ('created','updated') and f.new_value is not null and f.new_value is distinct from f.old_value;
  update public.products p set
    name_en=coalesce(r.name_en,p.name_en),
    subtitle_en=coalesce(r.subtitle_en,p.subtitle_en),
    description_en=coalesce(r.description_en,p.description_en),
    colour_en=coalesce(r.colour_en,p.colour_en),
    collection=coalesce(r.collection,p.collection),
    size=coalesce(r.size,p.size),
    variant_group=coalesce(r.variant_group,p.variant_group),
    badge_ka=coalesce(r.badge_ka,p.badge_ka),
    badge_en=coalesce(r.badge_en,p.badge_en)
  from public.import_rows r where r.batch_id=p_batch and r.status in ('created','updated') and p.sku=r.sku
    and ((r.name_en is not null and r.name_en is distinct from p.name_en) or (r.subtitle_en is not null and r.subtitle_en is distinct from p.subtitle_en) or (r.description_en is not null and r.description_en is distinct from p.description_en) or (r.colour_en is not null and r.colour_en is distinct from p.colour_en) or (r.collection is not null and r.collection is distinct from p.collection) or (r.size is not null and r.size is distinct from p.size) or (r.variant_group is not null and r.variant_group is distinct from p.variant_group) or (r.badge_ka is not null and r.badge_ka is distinct from p.badge_ka) or (r.badge_en is not null and r.badge_en is distinct from p.badge_en));
  return v_result;
end $$;

create or replace function public.preview_master_with_storage(p_batch uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_counts jsonb; v_plan jsonb; v_status text;
begin
  select status into v_status from public.import_batches where id=p_batch for update;
  if v_status is distinct from 'STAGED' then raise exception 'BATCH_NOT_STAGED'; end if;
  if exists(select 1 from public.import_batches where id=p_batch and storage_image_plan is not null) then raise exception 'BATCH_ALREADY_PREVIEWED'; end if;
  v_counts:=public.preview_extended_master(p_batch);
  v_plan:=public.master_storage_plan(p_batch);
  update public.import_batches set storage_image_plan=v_plan where id=p_batch;
  return v_counts||jsonb_build_object('media',jsonb_build_object(
    'matched_products',(select count(*) from jsonb_array_elements(v_plan) r where jsonb_array_length(r->'images')>0),
    'images',(select coalesce(sum(jsonb_array_length(r->'images')),0) from jsonb_array_elements(v_plan) r),
    'missing_products',(select count(*) from jsonb_array_elements(v_plan) r where jsonb_array_length(r->'images')=0 and not (r->>'has_gallery')::boolean),
    'extra_images',(select coalesce(sum((r->>'extra')::int),0) from jsonb_array_elements(v_plan) r),
    'sample',(select coalesce(jsonb_agg(x),'[]'::jsonb) from (select r->>'sku' as sku,r->>'status' as status,
        jsonb_array_length(r->'images') as images,(select coalesce(jsonb_agg(i->>'path'),'[]'::jsonb) from jsonb_array_elements(r->'images') i) as paths,(r->>'has_gallery')::boolean as has_gallery,
        (r->>'extra')::int as extra from jsonb_array_elements(v_plan) r
        order by jsonb_array_length(r->'images') desc,r->>'sku' limit 100) x)
  ));
end $$;


create or replace function public.apply_master_with_storage(p_batch uuid,p_by text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_plan jsonb; v_result jsonb; v_images int; v_status text;
begin
  select status,storage_image_plan into v_status,v_plan from public.import_batches where id=p_batch for update;
  if v_status is distinct from 'STAGED' or v_plan is null then raise exception 'BATCH_NOT_PREVIEWED'; end if;
  -- Serialise catalogue edits while validating the approved plan.
  lock table public.products,public.product_images,public.product_owned_images,public.product_image_storage_links in share row exclusive mode;
  -- Lock approved object metadata against concurrent changes/deletions.
  perform 1 from storage.objects o
    where o.id in(select (i->>'object_id')::uuid from jsonb_array_elements(v_plan) r
      cross join lateral jsonb_array_elements(r->'images') i)
    for share;
  if public.master_storage_plan(p_batch) is distinct from v_plan then
    raise exception 'STORAGE_PLAN_CHANGED: cancel and preview the workbook again';
  end if;
  -- Refuse stale product identity before the legacy function's create/update.
  if exists(select 1 from jsonb_array_elements(v_plan) r
    left join public.products p on p.sku=r->>'sku'
    where p.id is distinct from (r->>'product_id')::uuid
       or ((r->>'status'='created') is distinct from (p.id is null))) then
    raise exception 'PRODUCT_PLAN_CHANGED';
  end if;
  v_result:=public.apply_extended_master(p_batch,p_by);
  insert into public.product_owned_images(product_id,storage_path,position)
    select p.id,i->>'path',(i->>'position')::int
    from jsonb_array_elements(v_plan) r join public.products p on p.sku=r->>'sku'
    cross join lateral jsonb_array_elements(r->'images') i;
  get diagnostics v_images=row_count;
  insert into public.audit_log(entity_type,entity_id,action,field,new_value,changed_by,reason)
    select 'product',p.id::text,'IMPORT','storage_images',(r->'images')::text,p_by,'Product Master Storage assignment'
    from jsonb_array_elements(v_plan) r join public.products p on p.sku=r->>'sku'
    where jsonb_array_length(r->'images')>0;
  return v_result||jsonb_build_object('images_attached',v_images);
end $$;


revoke all on function public.master_extended_field_plan(uuid) from public,anon,authenticated;
revoke all on function public.preview_extended_master(uuid) from public,anon,authenticated;
revoke all on function public.apply_extended_master(uuid,text) from public,anon,authenticated;
comment on column public.products.variant_group is 'Explicit group key assigned by an admin or a confirmed Product Master import. Blank import cells preserve existing groups; no automatic name grouping.';
