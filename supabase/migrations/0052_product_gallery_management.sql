-- Presentation preferences are separate from source image provenance.
create table public.product_gallery_preferences (
  product_id uuid primary key references public.products(id) on delete cascade,
  ordered_paths text[] not null default '{}',
  hidden_paths text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.product_gallery_preferences enable row level security;
create policy product_gallery_preferences_read on public.product_gallery_preferences
for select to anon,authenticated using(exists(select 1 from public.products p
  where p.id=product_gallery_preferences.product_id and p.is_visible and p.is_active));
revoke all on public.product_gallery_preferences from public,anon,authenticated;
grant select on public.product_gallery_preferences to anon,authenticated;
grant select,insert,update,delete on public.product_gallery_preferences to service_role;

-- Only currently referenced migrated images and native associations are editable.
-- Include source order and object identity in the optimistic snapshot.
create function public.read_product_gallery(p_product uuid)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with prod as (select * from public.products where id=p_product),
  refs as (
    select l.storage_path as path,'migrated'::text as kind,0 as layer,a.ordinality as seq
      from prod p cross join lateral unnest(p.admin_image_urls) with ordinality a(url,ordinality)
      join public.product_image_storage_links l on l.product_id=p.id and l.source_url=a.url
    union all
    select l.storage_path,'migrated',1,row_number() over(order by i.is_primary desc,i.sort_order,i.id)
      from public.product_images i join public.product_image_storage_links l
      on l.product_id=i.product_id and l.source_url=i.url where i.product_id=p_product
    union all
    select n.storage_path,'native',2,n.position::bigint
      from public.product_owned_images n where n.product_id=p_product
  ), unique_refs as (
    select distinct on(path) path,kind,layer,seq from refs order by path,layer,seq
  ), items as (
    select r.*,o.id as object_id,o.updated_at as object_version,
      coalesce(r.path=any(g.hidden_paths),false) as hidden,
      array_position(g.ordered_paths,r.path) as preference
    from unique_refs r left join public.product_gallery_preferences g on g.product_id=p_product
    left join storage.objects o on o.bucket_id='product-images' and o.name=r.path
  )
  select case when not exists(select 1 from prod) then null else jsonb_build_object(
    'product_id',p_product,'sku',(select sku from prod),
    'revision',(select updated_at from public.product_gallery_preferences where product_id=p_product),
    'admin_urls',(select admin_image_urls from prod),
    'source_gallery',(select coalesce(jsonb_agg(jsonb_build_array(id,url,sort_order,is_primary) order by is_primary desc,sort_order,id),'[]'::jsonb)
      from public.product_images where product_id=p_product),
    'items',(select coalesce(jsonb_agg(jsonb_build_object('path',path,'kind',kind,'hidden',hidden,
      'object_id',object_id,'object_version',object_version) order by hidden,preference nulls last,layer,seq,path),'[]'::jsonb) from items)
  ) end
$$;

create function public.save_product_gallery(p_product uuid,p_expected jsonb,p_ordered text[],p_hidden text[],p_detach text[],p_by text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_current jsonb; v_all text[]; v_combined text[]; v_item jsonb; v_count int;
begin
  if p_expected is null or p_ordered is null or p_hidden is null or p_detach is null
    or nullif(btrim(p_by),'') is null then raise exception 'INVALID_GALLERY_REQUEST'; end if;
  lock table public.products,public.product_images,public.product_owned_images,public.product_image_storage_links,public.product_gallery_preferences
    in share row exclusive mode;
  perform 1 from storage.objects o where o.bucket_id='product-images'
    and o.id in(select (x->>'object_id')::uuid from jsonb_array_elements(p_expected->'items') x) for share;
  v_current:=public.read_product_gallery(p_product);
  if v_current is null or v_current is distinct from p_expected then raise exception 'GALLERY_CHANGED: reload and review'; end if;
  select coalesce(array_agg(x->>'path' order by x->>'path'),'{}') into v_all from jsonb_array_elements(v_current->'items') x;
  v_combined:=p_ordered||p_hidden||p_detach;
  if cardinality(v_combined)>500 or cardinality(v_combined)<>cardinality(v_all)
    or (select count(distinct x) from unnest(v_combined) x)<>cardinality(v_all)
    or not (v_combined @> v_all and v_all @> v_combined) then raise exception 'INVALID_GALLERY_PARTITION'; end if;
  for v_item in select x from jsonb_array_elements(v_current->'items') x loop
    if (v_item->>'path'=any(p_hidden) and v_item->>'kind'<>'migrated')
      or (v_item->>'path'=any(p_detach) and v_item->>'kind'<>'native') then
      raise exception 'INVALID_GALLERY_ACTION';
    end if;
    if v_item->>'path'=any(p_ordered) and v_item->>'object_id' is null then raise exception 'GALLERY_OBJECT_MISSING'; end if;
  end loop;
  delete from public.product_owned_images where product_id=p_product and storage_path=any(p_detach);
  get diagnostics v_count=row_count;
  if v_count<>cardinality(p_detach) then raise exception 'GALLERY_CHANGED'; end if;
  insert into public.product_gallery_preferences(product_id,ordered_paths,hidden_paths)
    values(p_product,p_ordered,p_hidden)
    on conflict(product_id) do update set ordered_paths=excluded.ordered_paths,hidden_paths=excluded.hidden_paths,updated_at=clock_timestamp();
  insert into public.audit_log(entity_type,entity_id,action,field,old_value,new_value,changed_by,reason)
    values('product',p_product::text,'OVERRIDE','storage_gallery', (v_current->'items')::text,
      jsonb_build_object('ordered',p_ordered,'hidden',p_hidden,'detached',p_detach)::text,p_by,'Storage gallery management');
  return public.read_product_gallery(p_product);
end $$;
revoke all on function public.read_product_gallery(uuid) from public,anon,authenticated;
revoke all on function public.save_product_gallery(uuid,jsonb,text[],text[],text[],text) from public,anon,authenticated;
grant execute on function public.read_product_gallery(uuid) to service_role;
grant execute on function public.save_product_gallery(uuid,jsonb,text[],text[],text[],text) to service_role;
