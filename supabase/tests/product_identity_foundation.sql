begin;
do $$
declare t text:=replace(gen_random_uuid()::text,'-',''); a uuid;b uuid;c uuid;d uuid;e uuid;f uuid;g uuid;
begin
  if has_table_privilege('anon','public.v_product_identity_transition','SELECT')
    or has_table_privilege('authenticated','public.v_product_identity_transition','SELECT')
    or has_table_privilege('service_role','public.v_product_identity_transition','SELECT')
    then raise exception 'identity transition access unsafe'; end if;
  insert into public.enza_products(product_id,producer_id,barcode,internal_code,secondary_barcode) values
    (t||'-1','D3AB9EECE8','0001-'||t,'art-'||t,'group-'||t),
    (t||'-2','D3AB9EECE8','dup-'||t,'art-'||t,null),
    (t||'-3','D3AB9EECE8','dup-'||t,'art-'||t,null),
    (t||'-4','D3AB9EECE8','both-'||t,'both-'||t,null);
  insert into public.products(slug,sku,name_ka,is_visible,is_active) values(t||'-a','0001-'||t,'Fixture',false,false) returning id into a;
  insert into public.products(slug,sku,barcode,name_ka,is_visible,is_active) values(t||'-b','old-'||t,'different-'||t,'Fixture',false,false) returning id into b;
  insert into public.products(slug,sku,name_ka,is_visible,is_active) values(t||'-c','dup-'||t,'Fixture',false,false) returning id into c;
  insert into public.products(slug,sku,name_ka,is_visible,is_active) values(t||'-d','art-'||t,'Fixture',false,false) returning id into d;
  insert into public.products(slug,sku,name_ka,is_visible,is_active) values(t||'-e','both-'||t,'Fixture',false,false) returning id into e;
  insert into public.products(slug,sku,name_ka,is_visible,is_active) values(t||'-f','missing-'||t,'Fixture',false,false) returning id into f;
  insert into public.products(slug,sku,barcode,name_ka,is_visible,is_active) values(t||'-g','equal-'||t,'equal-'||t,'Fixture',false,false) returning id into g;
  if not exists(select 1 from public.v_product_identity_transition where product_id=a and status='eligible_barcode_backfill' and artic_candidate='art-'||t and grouping_candidate='group-'||t)
    or not exists(select 1 from public.v_product_identity_transition where product_id=b and status='existing_barcode_conflict')
    or not exists(select 1 from public.v_product_identity_transition where product_id=c and status='ambiguous_erp_barcode')
    or not exists(select 1 from public.v_product_identity_transition where product_id=d and status='artic_only')
    or not exists(select 1 from public.v_product_identity_transition where product_id=e and status='barcode_and_artic_match')
    or not exists(select 1 from public.v_product_identity_transition where product_id=f and status='no_erp_match')
    or not exists(select 1 from public.v_product_identity_transition where product_id=g and status='already_equal')
    then raise exception 'identifier classification failed'; end if;
  update public.products set artic='art-'||t,grouping_code='group-'||t where id in(a,b);
  if (select count(*) from public.products where artic='art-'||t and grouping_code='group-'||t)<>2 then raise exception 'grouping must allow shared values'; end if;
  begin
    update public.products set artic=' ' where id=a;
    raise exception 'blank Artic accepted';
  exception when check_violation then null; end;
  if not exists(select 1 from public.products where id=a and sku='0001-'||t and barcode is null)
    then raise exception 'additive identity changed legacy data'; end if;
  raise notice 'Product identity fields, exact matches, ambiguity and access checks passed';
end $$;
rollback;
