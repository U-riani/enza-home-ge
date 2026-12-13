-- Native Storage galleries, independent of legacy HTTPS source references.
create table public.product_owned_images (
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text primary key check (
    storage_path ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,100}/[A-Za-z0-9][A-Za-z0-9_-]{0,100}_[0-9]{2,8}\.webp$'
    and left(split_part(storage_path,'/',2),length(split_part(storage_path,'/',1))+1)=split_part(storage_path,'/',1)||'_'
    and substring(split_part(storage_path,'/',2) from length(split_part(storage_path,'/',1))+2) ~ '^[0-9]{2,8}\.webp$'
  ),
  position integer not null check(position between 1 and 99999999),
  created_at timestamptz not null default now()
);
create index product_owned_images_product_idx on public.product_owned_images(product_id,position,storage_path);
alter table public.product_owned_images enable row level security;
create policy product_owned_images_public_read on public.product_owned_images
for select to anon,authenticated using(exists(select 1 from public.products p
  where p.id=product_owned_images.product_id and p.is_visible and p.is_active));
revoke all on public.product_owned_images from public,anon,authenticated;
grant select on public.product_owned_images to anon,authenticated;
grant select,insert,update,delete on public.product_owned_images to service_role;

-- The approved plan records only unassigned objects, never replaces a gallery.
alter table public.import_batches add column storage_image_plan jsonb;

create or replace function public.master_storage_plan(p_batch uuid)
returns jsonb language sql security definer set search_path=public,pg_temp
as $$
  with eligible as (
    select r.id,r.sku,r.status,p.id as product_id
    from public.import_rows r left join public.products p on p.sku=r.sku
    where r.batch_id=p_batch and r.status in ('created','updated','unchanged')
  ), candidates as (
    select e.id as row_id,e.sku,o.id as object_id,o.name as path,
      substring(split_part(o.name,'/',2) from length(e.sku)+2 for greatest(length(split_part(o.name,'/',2))-length(e.sku)-6,0)) as ordinal,
      o.updated_at
    from eligible e join storage.objects o
      on o.bucket_id='product-images' and split_part(o.name,'/',1)=e.sku
    where e.sku ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$'
      and e.sku !~* '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$'
      and left(split_part(o.name,'/',2),length(e.sku)+1)=e.sku||'_'
      and substring(split_part(o.name,'/',2) from length(e.sku)+2) ~ '^[0-9]{2,8}\.webp$'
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
  v_counts:=public.preview_product_master(p_batch);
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
  v_result:=public.apply_product_master(p_batch,p_by);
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

revoke all on function public.master_storage_plan(uuid) from public,anon,authenticated;
revoke all on function public.preview_master_with_storage(uuid) from public,anon,authenticated;
revoke all on function public.apply_master_with_storage(uuid,text) from public,anon,authenticated;
grant execute on function public.preview_master_with_storage(uuid) to service_role;
grant execute on function public.apply_master_with_storage(uuid,text) to service_role;
