-- Metadata-only regression: no real objects are uploaded or deleted.
begin;
do $$
declare
  v_sku text:='gallery-'||substr(replace(gen_random_uuid()::text,'-',''),1,12);
  v_id uuid; v_a text; v_b text; v_c text;
  v_before jsonb; v_after jsonb; v_library jsonb;
begin
  v_a:=v_sku||'/'||v_sku||'_01.webp';
  v_b:=v_sku||'/'||v_sku||'_02.webp';
  v_c:=v_sku||'/'||v_sku||'_03.webp';
  insert into public.products(sku,slug,name_ka,is_visible)
    values(v_sku,v_sku,'Gallery regression',false) returning id into v_id;
  insert into public.product_images(product_id,url,is_primary)
    values(v_id,'https://example.invalid/gallery-original.webp',true);
  insert into public.product_image_storage_links(product_id,source_url,storage_path,sha256)
    values(v_id,'https://example.invalid/gallery-original.webp',v_a,repeat('a',64));
  insert into public.product_owned_images(product_id,storage_path,"position")
    values(v_id,v_b,2),(v_id,v_c,3);
  insert into storage.objects(bucket_id,name,metadata) values
    ('product-images',v_a,'{"mimetype":"image/webp","size":100}'),
    ('product-images',v_b,'{"mimetype":"image/webp","size":100}'),
    ('product-images',v_c,'{"mimetype":"image/webp","size":100}');
  v_before:=public.read_product_gallery(v_id);
  if jsonb_array_length(v_before->'items')<>3 or v_before->'items'->0->>'path'<>v_a then
    raise exception 'Unexpected initial gallery %',v_before;
  end if;
  -- Duplicate paths and a migrated detach must be rejected without writes.
  begin
    perform public.save_product_gallery(v_id,v_before,array[v_b,v_b],array[v_a],array[]::text[],'test');
    raise exception 'Expected invalid partition';
  exception when others then
    if sqlerrm<>'INVALID_GALLERY_PARTITION' then raise; end if;
  end;
  begin
    perform public.save_product_gallery(v_id,v_before,array[v_b,v_c],array[]::text[],array[v_a],'test');
    raise exception 'Expected invalid migrated detach';
  exception when others then
    if sqlerrm<>'INVALID_GALLERY_ACTION' then raise; end if;
  end;
  v_after:=public.save_product_gallery(v_id,v_before,array[v_b],array[v_a],array[v_c],'test');
  if jsonb_array_length(v_after->'items')<>2 or v_after->'items'->0->>'path'<>v_b then raise exception 'Incorrect updated gallery'; end if;
  if not exists(select 1 from public.product_gallery_preferences where product_id=v_id and ordered_paths=array[v_b] and hidden_paths=array[v_a]) then raise exception 'Gallery preferences missing'; end if;
  if exists(select 1 from public.product_owned_images where storage_path=v_c) then raise exception 'Native image not detached'; end if;
  if not exists(select 1 from public.product_image_storage_links where storage_path=v_a)
    or not exists(select 1 from public.product_images where product_id=v_id and url='https://example.invalid/gallery-original.webp')
    or (select count(*) from storage.objects where bucket_id='product-images' and name in(v_a,v_b,v_c))<>3
    or not exists(select 1 from public.products where id=v_id and not is_visible) then
    raise exception 'Original gallery, Storage object or visibility changed';
  end if;
  v_library:=public.list_product_media_library(v_sku,'ready',1);
  if (v_library->>'total')::int<>1 or v_library->'rows'->0->>'path'<>v_c then raise exception 'Detached image not available for reassignment'; end if;
  begin
    perform public.save_product_gallery(v_id,v_before,array[v_a,v_b,v_c],array[]::text[],array[]::text[],'test');
    raise exception 'Expected stale snapshot rejection';
  exception when others then
    if sqlerrm not like 'GALLERY_CHANGED:%' then raise; end if;
  end;
  v_after:=public.save_product_gallery(v_id,v_after,array[v_a,v_b],array[]::text[],array[]::text[],'test');
  if v_after->'items'->0->>'path'<>v_a or not exists(select 1 from public.product_gallery_preferences where product_id=v_id and cardinality(hidden_paths)=0) then
    raise exception 'Migrated restore failed';
  end if;
  if not exists(select 1 from public.audit_log where entity_id=v_id::text and field='storage_gallery') then raise exception 'Gallery audit missing'; end if;
  raise notice 'Storage gallery ordering, hide/restore, detachment, stale snapshot and preservation checks passed.';
end $$;
rollback;
