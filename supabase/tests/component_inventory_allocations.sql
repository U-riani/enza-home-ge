-- Disposable LOCAL database only. The complete feed replacement, fixtures and
-- reservations all roll back, even if a test fails.
begin;
do $$
declare
  v_tag text := replace(gen_random_uuid()::text,'-','');
  a text := 'test-a-'||v_tag; b text := 'test-b-'||v_tag;
  wa text := 'test-wa-'||v_tag; wb text := 'test-wb-'||v_tag;
  sku1 text := 'test-table-'||v_tag; sku2 text := 'test-chair-'||v_tag;
  p1 uuid; p2 uuid; o1 uuid; o2 uuid; oi1 uuid; oi2 uuid;
  v_feed jsonb; v_result jsonb;
begin
  if has_function_privilege('anon','public.reserve_component_order(uuid)','EXECUTE')
    or has_function_privilege('service_role','public.reserve_component_order(uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.import_component_feed(jsonb)','EXECUTE')
    or has_function_privilege('anon','public.read_order_component_allocations(uuid)','EXECUTE') then
    raise exception 'component permissions unsafe';
  end if;
  delete from public.erp_component_feed where singleton=true;
  v_feed:=jsonb_build_object('complete',true,'captured_at',now()::text,
    'items',jsonb_build_array(jsonb_build_object('erp_id',a,'barcode','0001','internal_code','TABLE','secondary_barcode','001','master_product_id','MASTER','name','Top'),
      jsonb_build_object('erp_id',b,'barcode','0002','internal_code','TABLE','secondary_barcode','002','master_product_id','MASTER','name','Leg')),
    'warehouses',jsonb_build_array(jsonb_build_object('warehouse_id',wa,'name','A','sellable',true),jsonb_build_object('warehouse_id',wb,'name','B','sellable',true)),
    'stock',jsonb_build_array(jsonb_build_object('erp_id',a,'warehouse_id',wa,'quantity',2),
      jsonb_build_object('erp_id',b,'warehouse_id',wa,'quantity',8),
      jsonb_build_object('erp_id',a,'warehouse_id',wb,'quantity',5),
      jsonb_build_object('erp_id',b,'warehouse_id',wb,'quantity',3)));
  perform public.import_component_feed(v_feed);
  begin
    perform public.import_component_feed(v_feed);
    raise exception 'old snapshot accepted';
  exception when others then if sqlerrm<>'STALE_COMPONENT_FEED' then raise; end if; end;
  insert into public.products(slug,sku,name_ka,is_visible,is_active) values(sku1,sku1,'Test table',false,false) returning id into p1;
  insert into public.products(slug,sku,name_ka,is_visible,is_active) values(sku2,sku2,'Test chair',false,false) returning id into p2;
  perform public.save_component_draft(sku1,0,jsonb_build_array(jsonb_build_object('erp_id',a,'required_quantity',1),jsonb_build_object('erp_id',b,'required_quantity',4)),'test');
  perform public.save_component_draft(sku2,0,jsonb_build_array(jsonb_build_object('erp_id',b,'required_quantity',1)),'test');
  v_result:=public.preview_component_stock(sku1);
  if (v_result->>'available')::int<>2 then raise exception 'cross warehouse complete units incorrect: %',v_result; end if;
  insert into public.orders(order_number,contact_name,phone,subtotal,total) values('test-one-'||v_tag,'Test customer','00000',100,100) returning id into o1;
  insert into public.order_items(order_id,product_id,sku_at_purchase,product_name_at_purchase,quantity,unit_price_at_purchase,line_total)
    values(o1,p1,sku1,'Test table',2,50,100) returning id into oi1;
  perform public.reserve_component_order(o1);
  if (select sum(physical_quantity) from public.order_item_component_allocations where order_item_id=oi1)<>10 then raise exception 'incorrect snapshot quantities'; end if;
  if (public.preview_component_stock(sku1)->>'available')::int<>0 then raise exception 'reservations not deducted'; end if;
  if (public.preview_component_stock(sku2)->>'available')::int<>3 then raise exception 'shared components not deducted'; end if;
  insert into public.orders(order_number,contact_name,phone,subtotal,total) values('test-two-'||v_tag,'Test customer','00000',40,40) returning id into o2;
  insert into public.order_items(order_id,product_id,sku_at_purchase,product_name_at_purchase,quantity,unit_price_at_purchase,line_total)
    values(o2,p2,sku2,'Test chair',4,10,40) returning id into oi2;
  begin
    perform public.reserve_component_order(o2);
    raise exception 'oversold shared component';
  exception when others then if sqlerrm not like 'COMPONENT_STOCK_SHORT:%' then raise; end if; end;
  if exists(select 1 from public.order_item_component_allocations where order_item_id=oi2) then raise exception 'partial failed allocation persisted'; end if;
  update public.erp_items set barcode='CHANGED' where erp_id=a;
  perform public.save_component_draft(sku1,1,jsonb_build_array(jsonb_build_object('erp_id',a,'required_quantity',2)),'test');
  if not exists(select 1 from public.order_item_component_allocations where order_item_id=oi1 and erp_id=a and barcode_at_purchase='0001' and internal_code_at_purchase='TABLE' and secondary_barcode_at_purchase='001' and master_product_id_at_purchase='MASTER' and required_per_unit=1) then raise exception 'snapshot changed with mapping'; end if;
  if jsonb_array_length(public.read_order_component_allocations(o1))<>2 then raise exception 'order snapshot API missing rows'; end if;
  raise notice 'Component inventory and allocation tests passed';
end;
$$;
rollback;
