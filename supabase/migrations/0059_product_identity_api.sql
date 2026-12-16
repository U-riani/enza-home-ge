-- Phase 3.3.3A: UUID-based business identity contract. Legacy routes remain compatible.
begin;
create function public.read_product_identity(p_product_id uuid)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select jsonb_build_object('product_id',id,'barcode',barcode,'artic',artic,'grouping_code',grouping_code)
  from public.products where id=p_product_id
$$;
create function public.find_product_identity_by_barcode(p_barcode text)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select public.read_product_identity(id) from public.products
  where barcode=p_barcode and length(p_barcode) between 1 and 200 and p_barcode=btrim(p_barcode)
$$;

-- Full three-field compare-and-swap. Explicit null clears a code; missing keys are invalid.
-- Does not rewrite the old SKU, technical ERP link, URL, stock, or approved compositions.
create function public.update_product_identity(p_product_id uuid,p_expected jsonb,p_codes jsonb,p_by text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_before jsonb; v_after jsonb; v_key text;
begin
  if p_product_id is null or nullif(btrim(p_by),'') is null
    or jsonb_typeof(p_expected) is distinct from 'object'
    or jsonb_typeof(p_codes) is distinct from 'object' then raise exception 'INVALID_PRODUCT_IDENTITY'; end if;
  if (select count(*) from jsonb_object_keys(p_expected))<>3
    or (select count(*) from jsonb_object_keys(p_codes))<>3 then raise exception 'INVALID_PRODUCT_IDENTITY'; end if;
  foreach v_key in array array['barcode','artic','grouping_code'] loop
    if not (p_expected ? v_key and p_codes ? v_key)
      or jsonb_typeof(p_expected->v_key) not in ('string','null')
      or jsonb_typeof(p_codes->v_key) not in ('string','null')
      or (p_codes->>v_key is not null and (p_codes->>v_key<>btrim(p_codes->>v_key)
        or length(p_codes->>v_key) not between 1 and 200))
      then raise exception 'INVALID_PRODUCT_IDENTITY'; end if;
  end loop;
  -- Serialize identity writes, and lock the catalogue during cross-namespace checks.
  -- The old routes still use SKU, so do not assign another product's legacy key.
  lock table public.products in share row exclusive mode;
  perform 1 from public.products where id=p_product_id for update;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
  v_before:=public.read_product_identity(p_product_id);
  if v_before-'product_id' is distinct from p_expected then raise exception 'PRODUCT_IDENTITY_CONFLICT'; end if;
  if p_expected=p_codes then return v_before; end if;
  if p_codes->>'barcode' is distinct from p_expected->>'barcode'
    and p_codes->>'barcode' is not null
    and exists(select 1 from public.products p where p.id<>p_product_id
      and (p.barcode=p_codes->>'barcode' or p.sku=p_codes->>'barcode'))
    then raise exception 'BARCODE_IN_USE'; end if;
  update public.products set barcode=p_codes->>'barcode',artic=p_codes->>'artic',grouping_code=p_codes->>'grouping_code'
    where id=p_product_id;
  v_after:=public.read_product_identity(p_product_id);
  foreach v_key in array array['barcode','artic','grouping_code'] loop
    if v_before->v_key is distinct from v_after->v_key then
      insert into public.audit_log(entity_type,entity_id,action,field,old_value,new_value,changed_by,reason)
      values('product',p_product_id::text,'UPDATE',v_key,v_before->>v_key,v_after->>v_key,p_by,'Explicit commercial identity update');
    end if;
  end loop;
  return v_after;
end $$;
revoke all on function public.read_product_identity(uuid),public.find_product_identity_by_barcode(text),public.update_product_identity(uuid,jsonb,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.read_product_identity(uuid),public.find_product_identity_by_barcode(text),public.update_product_identity(uuid,jsonb,jsonb,text) to service_role;
commit;
