-- Metadata-only matching/transaction acceptance test. No actual Storage files
-- are created: every synthetic object row and catalogue change is rolled back.
begin;
do $$
declare
  v_sku text:='000'||substr(replace(gen_random_uuid()::text,'-',''),1,10);
  v_missing text:='test-missing-'||substr(gen_random_uuid()::text,1,8);
  v_batch uuid; v_next uuid; v_stale uuid; v_id uuid;
  v_preview jsonb; v_result jsonb; v_object uuid;
  v_path text;
begin
  if not exists(select 1 from storage.buckets where id='product-images') then
    raise exception 'Apply migration 0047 first';
  end if;
  v_path:=v_sku||'/'||v_sku||'_01.webp';
  insert into storage.objects(bucket_id,name,metadata) values
    ('product-images',v_path,'{"mimetype":"image/webp","size":100}'),
    ('product-images',v_sku||'/'||v_sku||'_02.webp','{"mimetype":"image/webp","size":100}'),
    ('product-images',v_sku||'/'||v_sku||'_00.webp','{"mimetype":"image/webp","size":100}'),
    ('product-images',v_sku||'/wrong_03.webp','{"mimetype":"image/webp","size":100}'),
    ('product-images',v_sku||'/'||v_sku||'_04.webp','{"mimetype":"image/png","size":100}');
  insert into public.import_batches(file_name,uploaded_by) values ('storage-test.xlsx','test') returning id into v_batch;
  insert into public.import_rows(batch_id,row_number,sku,name_ka,is_visible) values
    (v_batch,2,v_sku,'Test product',true),(v_batch,3,v_missing,'Missing photo',true);
  v_preview:=public.preview_master_with_storage(v_batch);
  if (v_preview->'media'->>'images')::int<>2 or (v_preview->'media'->>'missing_products')::int<>1 then
    raise exception 'Unexpected matching preview: %',v_preview;
  end if;
  if exists(select 1 from public.products where sku in(v_sku,v_missing)) then raise exception 'Preview wrote products'; end if;
  v_result:=public.apply_master_with_storage(v_batch,'test');
  if (v_result->>'created')::int<>2 or (v_result->>'images_attached')::int<>2 then raise exception 'Unexpected apply: %',v_result; end if;
  select id into v_id from public.products where sku=v_sku and not is_visible;
  if v_id is null or (select count(*) from public.product_owned_images where product_id=v_id)<>2 then
    raise exception 'Hidden product/gallery invariant failed';
  end if;
  if not exists(select 1 from public.product_owned_images where product_id=v_id and storage_path=v_path and position=1) then raise exception 'Position 01 not retained'; end if;

  -- Product already exists, unchanged Excel row, an additional file is staged.
  insert into public.products(sku,slug,name_ka,is_visible) values
    ('test-other-'||v_sku,'test-other-'||v_sku,'Other test',false);
  insert into public.product_images(product_id,url,is_primary) values(v_id,'https://example.invalid/original.webp',true);
  insert into storage.objects(bucket_id,name,metadata) values
    ('product-images',v_sku||'/'||v_sku||'_03.webp','{"mimetype":"image/webp","size":100}') returning id into v_object;
  insert into public.import_batches(file_name,uploaded_by) values ('append-test.xlsx','test') returning id into v_next;
  insert into public.import_rows(batch_id,row_number,sku) values(v_next,2,v_sku);
  v_preview:=public.preview_master_with_storage(v_next);
  if (v_preview->>'unchanged')::int<>1 or (v_preview->'media'->>'images')::int<>1 then raise exception 'Unexpected append plan: %',v_preview; end if;
  v_result:=public.apply_master_with_storage(v_next,'test');
  if (v_result->>'images_attached')::int<>1 or (select count(*) from public.product_owned_images where product_id=v_id)<>3
    or not exists(select 1 from public.product_images where product_id=v_id and url='https://example.invalid/original.webp')
  then raise exception 'Append overwrote gallery or duplicated images'; end if;

  -- Changing the available object set after preview must invalidate apply.
  insert into public.import_batches(file_name,uploaded_by) values ('stale-test.xlsx','test') returning id into v_stale;
  insert into public.import_rows(batch_id,row_number,sku,name_ka) values(v_stale,2,v_sku,'Changed name');
  v_preview:=public.preview_master_with_storage(v_stale);
  insert into storage.objects(bucket_id,name,metadata) values
    ('product-images',v_sku||'/'||v_sku||'_05.webp','{"mimetype":"image/webp","size":100}');
  begin
    perform public.apply_master_with_storage(v_stale,'test');
    raise exception 'Expected stale plan rejection';
  exception when others then
    if sqlerrm not like 'STORAGE_PLAN_CHANGED:%' then raise; end if;
  end;
  if exists(select 1 from public.products where id=v_id and name_ka='Changed name') then raise exception 'Stale apply changed product'; end if;
  raise notice 'Master Storage matching, hidden products, append and stale plan checks passed.';
end $$;
rollback;
