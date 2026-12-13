-- Synthetic object metadata only, never actual Storage bytes.
begin;
do $$
declare
  v_sku text:='library-'||substr(replace(gen_random_uuid()::text,'-',''),1,12);
  v_unknown text;
  v_id uuid; v_path text; v_legacy text; v_object uuid;
  v_data jsonb; v_item jsonb; v_result jsonb;
begin
  v_unknown:=v_sku||'-unknown';
  v_path:=v_sku||'/'||v_sku||'_01.webp';
  v_legacy:=v_sku||'/'||v_sku||'_02.webp';
  insert into public.products(sku,slug,name_ka,is_visible) values(v_sku,v_sku,'Library test',false) returning id into v_id;
  insert into public.product_images(product_id,url,is_primary) values(v_id,'https://example.invalid/library.webp',true);
  insert into public.product_image_storage_links(product_id,source_url,storage_path,sha256)
    values(v_id,'https://example.invalid/library.webp',v_legacy,repeat('a',64));
  insert into storage.objects(bucket_id,name,metadata)
    values('product-images',v_path,'{"mimetype":"image/webp","size":100}') returning id into v_object;
  insert into storage.objects(bucket_id,name,metadata) values
    ('product-images',v_legacy,'{"mimetype":"image/webp","size":100}'),
    ('product-images',v_unknown||'/'||v_unknown||'_01.webp','{"mimetype":"image/webp","size":100}'),
    ('product-images',v_sku||'/'||v_sku||'_00.webp','{"mimetype":"image/webp","size":100}');
  v_data:=public.list_product_media_library(v_sku,'all',1);
  if (v_data->>'total')::int<>4 then raise exception 'Expected 4 objects: %',v_data; end if;
  if (select count(distinct r->>'status') from jsonb_array_elements(v_data->'rows') r)<>4 then raise exception 'Wrong status classification: %',v_data; end if;
  v_data:=public.list_product_media_library(v_sku,'ready',1);
  if (v_data->>'total')::int<>1 then raise exception 'Wrong ready filter'; end if;
  v_item:=v_data->'rows'->0;
  -- Stale product or object IDs must refuse the entire operation.
  begin
    perform public.attach_product_media_library(jsonb_build_array(v_item||jsonb_build_object('product_id',gen_random_uuid())),'test');
    raise exception 'Expected stale identity rejection';
  exception when others then
    if sqlerrm not like 'MEDIA_SELECTION_CHANGED:%' then raise; end if;
  end;
  begin
    perform public.attach_product_media_library(jsonb_build_array(v_item,v_item),'test');
    raise exception 'Expected duplicate rejection';
  exception when others then
    if sqlerrm<>'DUPLICATE_MEDIA_SELECTION' then raise; end if;
  end;
  v_result:=public.attach_product_media_library(jsonb_build_array(v_item),'test');
  if (v_result->>'attached')::int<>1 or not exists(select 1 from public.product_owned_images where product_id=v_id and storage_path=v_path and position=1) then raise exception 'Attachment failed'; end if;
  if not exists(select 1 from public.products where id=v_id and not is_visible) or not exists(select 1 from public.product_image_storage_links where product_id=v_id and storage_path=v_legacy) then raise exception 'Existing gallery or visibility changed'; end if;
  if not exists(select 1 from public.audit_log where entity_id=v_id::text and field='storage_images' and new_value=v_path) then raise exception 'Attachment audit missing'; end if;
  begin
    perform public.attach_product_media_library(jsonb_build_array(v_item),'test');
    raise exception 'Expected repeated attach rejection';
  exception when others then
    if sqlerrm not like 'MEDIA_SELECTION_CHANGED:%' then raise; end if;
  end;
  v_data:=public.list_product_media_library(v_sku,'assigned',1);
  if (v_data->>'total')::int<>2 then raise exception 'Assigned count not refreshed'; end if;
  raise notice 'Product media library classification, filtering, attachment, audit and stale selection checks passed.';
end $$;
rollback;
