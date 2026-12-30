begin;
do $$
declare t text:=replace(gen_random_uuid()::text,'-',''); a text; b text; c text; code text; bc text; batch uuid; result jsonb; prod uuid;
begin
 a:='A-'||t;b:='B-'||t;c:='C-'||t;code:='SEC-'||t;bc:='SET-'||t;
 insert into public.erp_items(erp_id,barcode,name,internal_code,secondary_barcode,source_present)
 values(a,a,'Headboard','ART-A',code,true),(b,b,'Base','ART-B',code,true),(c,c,'Other','ART-C',code||'-other',true);
 if jsonb_array_length(public.resolve_erp_secondary_components(code))<>2 then raise exception 'exact group failed'; end if;
 insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('secondary','test','partial',true) returning id into batch;
 insert into public.import_rows(batch_id,row_number,barcode,grouping_code,requested_secondary_code,name_ka)
 values(batch,2,bc,code,code,'Bed');
 result:=public.preview_composition_master(batch);
 if (result->>'created')::int<>1 or result->'compositions'->0->>'source'<>'secondary'
 or jsonb_array_length(result->'compositions'->0->'components')<>2 then raise exception 'secondary preview failed %',result; end if;
 if exists(select 1 from public.products where barcode=bc) then raise exception 'preview wrote product'; end if;
 update public.erp_items set secondary_barcode=code where erp_id=c;
 begin perform public.apply_composition_master(batch,'test');raise exception 'changed group applied'; exception when others then if sqlerrm not like 'COMPOSITION_PLAN_CHANGED:%' then raise; end if; end;
 update public.erp_items set secondary_barcode=code||'-other' where erp_id=c;
 result:=public.apply_composition_master(batch,'test');
 select id into strict prod from public.products where barcode=bc and grouping_code=code and not is_visible;
 if (result->>'drafts_saved')::int<>1 or (select count(*) from public.product_component_drafts where product_id=prod and required_quantity=1)<>2
 or exists(select 1 from public.product_composition_versions where product_id=prod) then raise exception 'auto draft failed'; end if;
 insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('explicit','test','partial',true) returning id into batch;
 insert into public.import_rows(batch_id,row_number,barcode,grouping_code,requested_secondary_code,name_ka,requested_components)
 values(batch,2,bc||'-custom',code,code,'Custom',jsonb_build_array(jsonb_build_object('barcode',b,'required_quantity',4),jsonb_build_object('barcode',c,'required_quantity',1)));
 result:=public.preview_composition_master(batch);
 if result->'compositions'->0->>'source'<>'explicit' or not exists(select 1 from jsonb_array_elements(result->'compositions'->0->'components') x where x->>'barcode'=b and (x->>'required_quantity')::int=4)
 then raise exception 'explicit quantities lost'; end if;
 perform public.apply_composition_master(batch,'test');
 insert into public.import_batches(file_name,uploaded_by,mode,barcode_identity) values('unknown','test','partial',true) returning id into batch;
 insert into public.import_rows(batch_id,row_number,barcode,grouping_code,requested_secondary_code,name_ka)
 values(batch,5,bc||'-missing',code||'-missing',code||'-missing','Missing');
 begin perform public.preview_composition_master(batch);raise exception 'missing secondary accepted'; exception when others then if sqlerrm not like 'ERP_SECONDARY_INVALID: row 5:%' then raise; end if; end;
 update public.erp_items set source_present=false where erp_id=b;
 begin perform public.resolve_erp_secondary_components(code);raise exception 'absent component accepted'; exception when others then if sqlerrm not like 'Secondary Code contains%' then raise; end if; end;
 update public.erp_items set source_present=true where erp_id=b;
 update public.erp_items set barcode=a where erp_id=c;
 begin perform public.resolve_erp_secondary_components(code);raise exception 'ambiguous barcode accepted'; exception when others then if sqlerrm not like 'Secondary Code contains%' then raise; end if; end;
 if has_function_privilege('anon','public.resolve_erp_secondary_components(text)','EXECUTE') or has_function_privilege('authenticated','public.resolve_erp_secondary_components(text)','EXECUTE') then raise exception 'unsafe lookup permissions'; end if;
 raise notice 'Exact Secondary Code resolution, preview drift, custom quantity, missing/absent/ambiguous items and privileges passed';
end $$;
rollback;
