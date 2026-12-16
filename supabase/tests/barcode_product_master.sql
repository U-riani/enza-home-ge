begin;
do $$
declare t text:=replace(gen_random_uuid()::text,'-',''); a uuid;b uuid;c uuid;d uuid; result jsonb;
begin
  insert into public.products(slug,sku,barcode,name_ka,is_visible,is_active) values(t||'-a',t||'-legacy',t||'-bc','Fixture',false,false) returning id into a;
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('test','test','partial',true) returning id into b;
  insert into public.import_rows(batch_id,row_number,barcode,artic,grouping_code,name_ka) values(b,2,t||'-bc','ART-'||t,'GROUP-'||t,'Updated'),(b,3,'0001-'||t,'ART-'||t,null,'New');
  result:=public.preview_barcode_master(b);
  if (result->>'updated')::int<>1 or (result->>'created')::int<>1 then raise exception 'barcode preview failed: %',result; end if;
  if not exists(select 1 from public.products where id=a and artic is null and name_ka='Fixture') then raise exception 'preview wrote product'; end if;
  perform public.apply_barcode_master(b,'test');
  if not exists(select 1 from public.products where id=a and sku=t||'-legacy' and barcode=t||'-bc' and artic='ART-'||t and grouping_code='GROUP-'||t and name_ka='Updated') then raise exception 'existing barcode update failed'; end if;
  if not exists(select 1 from public.products where barcode='0001-'||t and artic='ART-'||t and not is_visible) then raise exception 'new barcode product failed'; end if;
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('collision','test','partial',true) returning id into c;
  insert into public.import_rows(batch_id,row_number,barcode,name_ka) values(c,2,t||'-legacy','Wrong');
  begin perform public.preview_barcode_master(c);raise exception 'legacy collision accepted'; exception when others then if sqlerrm not like 'LEGACY_BARCODE_COLLISION:%' then raise; end if; end;
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('stale','test','partial',true) returning id into d;
  insert into public.import_rows(batch_id,row_number,barcode,artic) values(d,2,t||'-bc','Other');
  perform public.preview_barcode_master(d);
  update public.products set artic='Changed' where id=a;
  begin perform public.apply_barcode_master(d,'test');raise exception 'stale barcode plan accepted'; exception when others then if sqlerrm not like 'BARCODE_PLAN_CHANGED:%' then raise; end if; end;
  if has_function_privilege('anon','public.preview_barcode_master(uuid)','EXECUTE') then raise exception 'public import permission'; end if;
  raise notice 'Barcode Product Master create, update, collision, stale plan and permission checks passed';
end $$;
rollback;
