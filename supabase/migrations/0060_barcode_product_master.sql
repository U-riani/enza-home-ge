-- Phase 3.3.5A — Product Master barcode-first transition.
begin;
alter table public.import_batches add column barcode_identity boolean not null default false,
  add column barcode_identity_plan jsonb;
alter table public.import_rows add column artic text,add column grouping_code text;
create or replace function public.master_extended_field_plan(p_batch uuid)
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
      ('badge_en',p.badge_en,r.badge_en),
      ('artic',p.artic,r.artic),('grouping_code',p.grouping_code,r.grouping_code)
  ) f(field,old_value,new_value)
  where r.batch_id=p_batch and r.status in ('created','updated','unchanged') and f.new_value is not null
$$;

create or replace function public.preview_extended_master(p_batch uuid)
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
    or length(r.name_en)>200 or length(r.subtitle_en)>300 or length(r.description_en)>4000 or length(r.colour_en)>120 or length(r.collection)>120 or length(r.size)>120 or length(r.variant_group)>80 or length(r.badge_ka)>40 or length(r.badge_en)>40 or length(r.artic)>200 or length(r.grouping_code)>200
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
    or (r.artic is not null and r.artic is distinct from p.artic)
    or (r.grouping_code is not null and r.grouping_code is distinct from p.grouping_code)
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

create or replace function public.apply_extended_master(p_batch uuid,p_by text)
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
      ('badge_en',p.badge_en,r.badge_en),
      ('artic',p.artic,r.artic),('grouping_code',p.grouping_code,r.grouping_code)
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
    badge_en=coalesce(r.badge_en,p.badge_en),
    artic=coalesce(r.artic,p.artic),grouping_code=coalesce(r.grouping_code,p.grouping_code)
  from public.import_rows r where r.batch_id=p_batch and r.status in ('created','updated') and p.sku=r.sku
    and ((r.name_en is not null and r.name_en is distinct from p.name_en) or (r.subtitle_en is not null and r.subtitle_en is distinct from p.subtitle_en) or (r.description_en is not null and r.description_en is distinct from p.description_en) or (r.colour_en is not null and r.colour_en is distinct from p.colour_en) or (r.collection is not null and r.collection is distinct from p.collection) or (r.size is not null and r.size is distinct from p.size) or (r.variant_group is not null and r.variant_group is distinct from p.variant_group) or (r.badge_ka is not null and r.badge_ka is distinct from p.badge_ka) or (r.badge_en is not null and r.badge_en is distinct from p.badge_en) or (r.artic is not null and r.artic is distinct from p.artic) or (r.grouping_code is not null and r.grouping_code is distinct from p.grouping_code));
  return v_result;
end $$;


create or replace function public.master_storage_plan(p_batch uuid)
returns jsonb language sql security definer set search_path=public,pg_temp
as $$
  with eligible as (
    select r.id,r.sku,r.status,p.id as product_id,
      case when b.barcode_identity then r.barcode else r.sku end as image_key
    from public.import_rows r join public.import_batches b on b.id=r.batch_id left join public.products p on p.sku=r.sku
    where r.batch_id=p_batch and r.status in ('created','updated','unchanged')
  ), candidates as (
    select e.id as row_id,e.sku,o.id as object_id,o.name as path,
      substring(split_part(o.name,'/',2) from length(e.image_key)+2 for greatest(length(split_part(o.name,'/',2))-length(e.image_key)-6,0)) as ordinal,
      o.updated_at
    from eligible e join storage.objects o
      on o.bucket_id='product-images' and split_part(o.name,'/',1)=e.image_key
    where e.image_key ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$'
      and e.image_key !~* '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$'
      and left(split_part(o.name,'/',2),length(e.image_key)+1)=e.image_key||'_'
      and substring(split_part(o.name,'/',2) from length(e.image_key)+2) ~ '^[0-9]{2,8}\.webp$'
      and o.name=split_part(o.name,'/',1)||'/'||split_part(o.name,'/',2)
      and o.metadata->>'mimetype'='image/webp'
      and not exists(select 1 from public.product_image_storage_links l where l.storage_path=o.name)
      and not exists(select 1 from public.product_owned_images l where l.storage_path=o.name)
  ), numbered as (
    select *,case when ordinal ~ '^[0-9]{2,8}$' then ordinal::int end as position
    from candidates
  ), canonical as (
    select *,row_number() over(partition by row_id order by position,path) as rank
    from numbered where position>0 and ordinal=lpad(position::text,greatest(2,length(position::text)),'0')
  ), per_row as (
    select e.id,e.sku,e.status,e.product_id,
      coalesce((select jsonb_agg(jsonb_build_object('path',c.path,'object_id',c.object_id,'updated_at',c.updated_at,'position',c.position) order by c.position,c.path)
        from canonical c where c.row_id=e.id and c.rank<=12),'[]'::jsonb) as images,
      (select count(*) from canonical c where c.row_id=e.id and c.rank>12) as extra,
      (exists(select 1 from public.product_images i where i.product_id=e.product_id)
       or exists(select 1 from public.product_owned_images i where i.product_id=e.product_id)
       or exists(select 1 from public.products p where p.id=e.product_id and cardinality(p.admin_image_urls)>0)) as has_gallery
    from eligible e
  )
  select coalesce(jsonb_agg(jsonb_build_object('row_id',id,'sku',sku,'status',status,'product_id',product_id,
    'images',images,'extra',extra,'has_gallery',has_gallery) order by sku,id),'[]'::jsonb) from per_row
$$;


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
    'sample',(select coalesce(jsonb_agg(x),'[]'::jsonb) from (select r->>'sku' as sku,(select ir.barcode from public.import_rows ir where ir.id=(r->>'row_id')::uuid) as barcode,r->>'status' as status,
        jsonb_array_length(r->'images') as images,(select coalesce(jsonb_agg(i->>'path'),'[]'::jsonb) from jsonb_array_elements(r->'images') i) as paths,(r->>'has_gallery')::boolean as has_gallery,
        (r->>'extra')::int as extra from jsonb_array_elements(v_plan) r
        order by jsonb_array_length(r->'images') desc,r->>'sku' limit 100) x)
  ));
end $$;



-- Fingerprint all staged barcode assignments and current product identities.
create function public.master_barcode_identity_plan(p_batch uuid)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_array(r.id,r.barcode,r.sku,r.artic,r.grouping_code,
    p.id,p.sku,p.artic,p.grouping_code,
    (select q.id from public.products q where q.sku=r.barcode)) order by r.id),'[]'::jsonb)
  from public.import_rows r left join public.products p on p.barcode=r.barcode
  where r.batch_id=p_batch
$$;

create function public.preview_barcode_master(p_batch uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_result jsonb; v_bad int;
begin
  perform 1 from public.import_batches where id=p_batch and status='STAGED' and barcode_identity and barcode_identity_plan is null for update;
  if not found then raise exception 'BARCODE_BATCH_NOT_STAGED'; end if;
  lock table public.products in share row exclusive mode;
  if not exists(select 1 from public.import_rows where batch_id=p_batch) then raise exception 'EMPTY_BARCODE_BATCH'; end if;
  select min(row_number) into v_bad from public.import_rows r where r.batch_id=p_batch and
    (r.barcode is null or length(r.barcode) not between 1 and 60 or r.barcode<>btrim(r.barcode)
      or lower(r.barcode) in ('ნიმუში','sample','example','sample-sku')
      or r.apex_product_code is not null or r.sku is not null
      or (r.artic is not null and (length(r.artic) not between 1 and 200 or r.artic<>btrim(r.artic)))
      or (r.grouping_code is not null and (length(r.grouping_code) not between 1 and 200 or r.grouping_code<>btrim(r.grouping_code))));
  if v_bad is not null then raise exception 'INVALID_BARCODE_ROW: %',v_bad; end if;
  if exists(select 1 from public.import_rows where batch_id=p_batch group by barcode having count(*)>1) then raise exception 'DUPLICATE_BARCODE_IN_FILE'; end if;
  -- Never fall back to SKU as an identity match. Do not create a duplicate
  -- for an unresolved legacy product or attach another product's image key.
  select min(r.row_number) into v_bad from public.import_rows r
    join public.products old on old.sku=r.barcode
    left join public.products matched on matched.barcode=r.barcode
    where r.batch_id=p_batch and old.id is distinct from matched.id;
  if v_bad is not null then raise exception 'LEGACY_BARCODE_COLLISION: row %. Assign correct barcode in product editor first.',v_bad; end if;
  update public.import_rows r set sku=coalesce((select p.sku from public.products p where p.barcode=r.barcode),r.barcode)
    where r.batch_id=p_batch;
  v_result:=public.preview_master_with_storage(p_batch);
  update public.import_batches set barcode_identity_plan=public.master_barcode_identity_plan(p_batch) where id=p_batch;
  return v_result;
end $$;

create function public.apply_barcode_master(p_batch uuid,p_by text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_plan jsonb;
begin
  select barcode_identity_plan into v_plan from public.import_batches where id=p_batch and status='STAGED' and barcode_identity for update;
  if v_plan is null then raise exception 'BARCODE_BATCH_NOT_PREVIEWED'; end if;
  lock table public.products in share row exclusive mode;
  if v_plan is distinct from public.master_barcode_identity_plan(p_batch) then raise exception 'BARCODE_PLAN_CHANGED: cancel and preview again'; end if;
  return public.apply_master_with_storage(p_batch,p_by);
end $$;
revoke all on function public.master_barcode_identity_plan(uuid),public.preview_barcode_master(uuid),public.apply_barcode_master(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.preview_barcode_master(uuid),public.apply_barcode_master(uuid,text) to service_role;
commit;
