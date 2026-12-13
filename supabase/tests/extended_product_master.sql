begin;
do $$
declare
  v_suffix text:=substr(replace(gen_random_uuid()::text,'-',''),1,12);
  v_sku text:='000'||v_suffix;
  v_missing text:='missing-'||v_suffix;
  v_invalid text:='invalid-'||v_suffix;
  v_group text:='family-'||v_suffix;
  v_batch uuid; v_id uuid; v_preview jsonb; v_result jsonb;
begin
  insert into public.import_batches(file_name,uploaded_by) values('extended-test.xlsx','test') returning id into v_batch;
  insert into public.import_rows(batch_id,row_number,sku,name_ka,name_en,subtitle_en,description_en,colour_en,collection,size,variant_group,badge_ka,badge_en,is_visible)
  values(v_batch,2,v_sku,'სკამი','Chair','Oak','Description','Brown','CORDELL','80x90',v_group,'ახალი','New',true),
        (v_batch,3,v_missing,null,null,null,null,null,null,null,null,null,null,true),
        (v_batch,4,v_invalid,'Test',null,null,null,null,null,null,'x',null,null,true);
  v_preview:=public.preview_master_with_storage(v_batch);
  if (v_preview->>'created')::int<>1 or (v_preview->>'invalid')::int<>2 then raise exception 'Unexpected preview %',v_preview; end if;
  if exists(select 1 from public.products where sku=v_sku) then raise exception 'Preview wrote product'; end if;
  v_result:=public.apply_master_with_storage(v_batch,'test');
  select id into v_id from public.products where sku=v_sku and not is_visible and name_en='Chair'
    and subtitle_en='Oak' and description_en='Description' and colour_en='Brown' and collection='CORDELL'
    and size='80x90' and variant_group=v_group and badge_ka='ახალი' and badge_en='New';
  if v_id is null or (v_result->>'created')::int<>1 then raise exception 'Expanded insert failed'; end if;
  if exists(select 1 from public.products where sku in(v_missing,v_invalid)) then raise exception 'Invalid rows created'; end if;
  -- A manually corrected Georgian field must survive an import.
  update public.products set admin_overrides=jsonb_build_object('name_ka',jsonb_build_object('value','Manual','base','სკამი','by','test','at',now())) where id=v_id;
  insert into public.import_batches(file_name,uploaded_by) values('extended-update.xlsx','test') returning id into v_batch;
  insert into public.import_rows(batch_id,row_number,sku,name_en,collection,variant_group)
    values(v_batch,2,v_sku,'Updated Chair','  ',null);
  v_preview:=public.preview_master_with_storage(v_batch);
  if (v_preview->>'updated')::int<>1 then raise exception 'Extended-only update not classified: %',v_preview; end if;
  perform public.apply_master_with_storage(v_batch,'test');
  if not exists(select 1 from public.products where id=v_id and name_en='Updated Chair'
    and collection='CORDELL' and variant_group=v_group and admin_overrides->'name_ka'->>'value'='Manual')
  then raise exception 'Partial update lost existing data'; end if;
  if not exists(select 1 from public.audit_log where entity_id=v_id::text and field='name_en' and old_value='Chair' and new_value='Updated Chair') then
    raise exception 'Extended audit missing'; end if;
  insert into public.import_batches(file_name,uploaded_by) values('repeat.xlsx','test') returning id into v_batch;
  insert into public.import_rows(batch_id,row_number,sku,name_en) values(v_batch,2,v_sku,'Updated Chair');
  v_preview:=public.preview_master_with_storage(v_batch);
  if (v_preview->>'unchanged')::int<>1 then raise exception 'Identical reimport not unchanged'; end if;
  insert into public.import_batches(file_name,uploaded_by) values('stale.xlsx','test') returning id into v_batch;
  insert into public.import_rows(batch_id,row_number,sku,name_en) values(v_batch,2,v_sku,'Stale edit');
  perform public.preview_master_with_storage(v_batch);
  update public.products set name_en='Newer manual edit' where id=v_id;
  begin
    perform public.apply_master_with_storage(v_batch,'test');
    raise exception 'Expected stale field rejection';
  exception when others then
    if sqlerrm not like 'EXTENDED_PRODUCT_PLAN_CHANGED:%' then raise; end if;
  end;
  if not exists(select 1 from public.products where id=v_id and name_en='Newer manual edit') then raise exception 'Newer edit overwritten'; end if;
  raise notice 'Extended Product Master create, partial update, validation, audit and stale field checks passed.';
end $$;
rollback;
