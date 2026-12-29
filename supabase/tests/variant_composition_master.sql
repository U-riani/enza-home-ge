begin;
do $$
declare t text:=replace(gen_random_uuid()::text,'-',''); art text; fam text; a text; b text; c text; batch uuid; res jsonb; p jsonb;
begin
  art:='ART-'||t;fam:='family-'||t;a:='a-'||t;b:='b-'||t;c:='c-'||t;
  insert into public.erp_items(erp_id,name,barcode,internal_code,source_present) values(a,'Headboard',a,art,true),(b,'Shared base',b,'different-artic',true);
  p:=jsonb_build_array(jsonb_build_object('barcode',a,'required_quantity',1),jsonb_build_object('barcode',b,'required_quantity',2));
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('variants','test','partial',true) returning id into batch;
  insert into public.import_rows(batch_id,row_number,barcode,artic,variant_group,name_ka,requested_components)
    values(batch,2,c||'-1',art,fam,'Bed 1',p),(batch,3,c||'-2',art,fam,'Bed 2',p);
  res:=public.preview_composition_master(batch);
  if (res->>'created')::int<>2 or jsonb_array_length(res->'compositions')<>2
    or not exists(select 1 from jsonb_array_elements(res->'compositions'->0->'components') x where x->>'barcode'=b and (x->>'artic_mismatch')::boolean)
    then raise exception 'variant preview failed %',res; end if;
  res:=public.apply_composition_master(batch,'test');
  if (res->>'drafts_saved')::int<>2 or (select count(*) from public.products where variant_group=fam and artic=art and not is_visible)<>2
    then raise exception 'variant apply failed %',res; end if;
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('different family','test','partial',true) returning id into batch;
  insert into public.import_rows(batch_id,row_number,barcode,artic,variant_group,name_ka) values(batch,2,c||'-3',art,'other-'||t,'Wrong family');
  begin perform public.preview_composition_master(batch);raise exception 'different family accepted'; exception when others then if sqlerrm not like 'ARTIC_ALREADY_ASSIGNED:%' then raise; end if; end;
  insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('no artic','test','partial',true) returning id into batch;
  insert into public.import_rows(batch_id,row_number,barcode,name_ka,requested_components) values(batch,2,c||'-no-artic','No Artic',p);
  res:=public.preview_composition_master(batch);
  if (res->>'created')::int<>1 or res->'compositions'->0->'artic' is distinct from 'null'::jsonb
    then raise exception 'optional Artic rejected %',res; end if;
  perform public.apply_composition_master(batch,'test');
  raise notice 'Variant family, shared Artic, explicit cross-Artic component warning, optional Artic and independent drafts passed';
end $$;
rollback;
