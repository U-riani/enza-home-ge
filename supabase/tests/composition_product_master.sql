begin;
do $$
declare t text:=replace(gen_random_uuid()::text,'-',''); a text; b text; art text; bc text; batch uuid; product uuid; p jsonb; res jsonb;
begin
  a:='0001-'||t;b:='0002-'||t;art:='ART-'||t;bc:='SET-'||t;
  insert into public.erp_items(erp_id,name,barcode,internal_code,source_present) values(a,'Headboard',a,art,true),(b,'Base',b,art,true);
  p:=jsonb_build_array(jsonb_build_object('barcode',a,'required_quantity',1),jsonb_build_object('barcode',b,'required_quantity',2));
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('composition','test','partial',true) returning id into batch;
  insert into public.import_rows(batch_id,row_number,barcode,artic,name_ka,requested_components) values(batch,2,bc,art,'Complete bed',p);
  res:=public.preview_composition_master(batch);
  if (res->>'created')::int<>1 or jsonb_array_length(res->'compositions')<>1 or jsonb_array_length(res->'compositions'->0->'components')<>2 then raise exception 'composition preview failed %',res; end if;
  if exists(select 1 from public.products where barcode=bc) then raise exception 'preview wrote product'; end if;
  res:=public.apply_composition_master(batch,'test');
  select id into strict product from public.products where barcode=bc and not is_visible;
  if (res->>'drafts_saved')::int<>1 or (select count(*) from public.product_component_drafts where product_id=product)<>2
    or not exists(select 1 from public.product_component_drafts where product_id=product and erp_id=b and required_quantity=2)
    or exists(select 1 from public.product_composition_versions where product_id=product)
    or exists(select 1 from public.products where barcode in (a,b)) then raise exception 'composition apply failed'; end if;
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('publication','test','partial',true) returning id into batch;
  insert into public.import_rows(batch_id,row_number,barcode,is_visible) values(batch,2,bc,true);
  begin perform public.preview_composition_master(batch);raise exception 'composition published through metadata'; exception when others then if sqlerrm not like 'COMPOSITION_PUBLICATION_NOT_ENABLED:%' then raise; end if; end;
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('duplicate artic','test','partial',true) returning id into batch;
  insert into public.import_rows(batch_id,row_number,barcode,artic,name_ka) values(batch,2,bc||'-other',art,'Duplicate');
  begin perform public.preview_composition_master(batch);raise exception 'duplicate Artic accepted'; exception when others then if sqlerrm not like 'ARTIC_ALREADY_ASSIGNED:%' then raise; end if; end;
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('stale','test','partial',true) returning id into batch;
  insert into public.import_rows(batch_id,row_number,barcode,artic,requested_components) values(batch,2,bc,art,p);
  perform public.preview_composition_master(batch);
  perform public.save_component_draft(bc,1,jsonb_build_array(jsonb_build_object('erp_id',a,'required_quantity',3)),'test');
  begin perform public.apply_composition_master(batch,'test');raise exception 'stale draft accepted'; exception when others then if sqlerrm not like 'COMPOSITION_PLAN_CHANGED:%' then raise; end if; end;
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('unverified','test','partial',true) returning id into batch;
  insert into public.import_rows(batch_id,row_number,barcode,artic,requested_components) values(batch,2,bc,art,p);
  update public.erp_items set source_present=false where erp_id=b;
  begin perform public.preview_composition_master(batch);raise exception 'unverified item accepted'; exception when others then if sqlerrm not like 'ERP_COMPONENT_NOT_VERIFIED_OR_ARTIC_MISMATCH:%' then raise; end if; end;
  if has_function_privilege('anon','public.preview_composition_master(uuid)','EXECUTE') or has_function_privilege('service_role','public.apply_barcode_master(uuid,text)','EXECUTE') then raise exception 'unsafe permissions'; end if;
  raise notice 'Composition Product Master preview, single product, draft, collision, stale plan, source and permissions passed';
end $$;
rollback;
