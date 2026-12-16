begin;
do $$
declare t text:=replace(gen_random_uuid()::text,'-',''); a uuid;b uuid;
  old_codes jsonb;new_codes jsonb;r jsonb;
begin
  if has_function_privilege('anon','public.read_product_identity(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.update_product_identity(uuid,jsonb,jsonb,text)','EXECUTE')
    or not has_function_privilege('service_role','public.update_product_identity(uuid,jsonb,jsonb,text)','EXECUTE')
    then raise exception 'Identity access unsafe'; end if;
  insert into public.products(slug,sku,name_ka,is_active,is_visible) values(t||'-a',t||'-legacy-a','Test',false,false) returning id into a;
  insert into public.products(slug,sku,barcode,name_ka,is_active,is_visible) values(t||'-b',t||'-legacy-b',t||'-barcode-b','Test',false,false) returning id into b;
  old_codes:=public.read_product_identity(a)-'product_id';
  new_codes:=jsonb_build_object('barcode','0001-'||t,'artic','art-'||t,'grouping_code',null);
  r:=public.update_product_identity(a,old_codes,new_codes,'test');
  if r-'product_id' is distinct from new_codes
    or public.find_product_identity_by_barcode('0001-'||t) is distinct from r
    or public.find_product_identity_by_barcode(t||'-legacy-a') is not null
    then raise exception 'UUID / barcode identity lookup failed'; end if;
  if not exists(select 1 from public.products where id=a and sku=t||'-legacy-a' and slug=t||'-a')
    or (select count(*) from public.audit_log where entity_id=a::text and field in ('barcode','artic'))<>2
    then raise exception 'legacy identity or audit changed incorrectly'; end if;
  begin
    perform public.update_product_identity(a,old_codes,new_codes,'test');
    raise exception 'stale update accepted';
  exception when others then if sqlerrm<>'PRODUCT_IDENTITY_CONFLICT' then raise; end if; end;
  begin
    perform public.update_product_identity(a,new_codes,jsonb_set(new_codes,'{barcode}',to_jsonb(t||'-barcode-b')),'test');
    raise exception 'duplicate barcode accepted';
  exception when others then if sqlerrm<>'BARCODE_IN_USE' then raise; end if; end;
  begin
    perform public.update_product_identity(a,new_codes,jsonb_set(new_codes,'{barcode}',to_jsonb(t||'-legacy-b')),'test');
    raise exception 'legacy key collision accepted';
  exception when others then if sqlerrm<>'BARCODE_IN_USE' then raise; end if; end;
  perform public.update_product_identity(b,public.read_product_identity(b)-'product_id',jsonb_build_object('barcode',t||'-barcode-b','artic','art-'||t,'grouping_code',null),'test');
  if (select count(*) from public.products where artic='art-'||t)<>2 then raise exception 'Shared Artic rejected'; end if;
  raise notice 'Product identity UUID lookup, exact barcode, stale update, collisions and audit passed';
end $$;
rollback;
