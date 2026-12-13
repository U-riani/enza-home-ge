-- Admin-only inventory of product Storage objects. No object writes/deletes.
create function public.product_media_library_rows()
returns table(path text,object_id uuid,updated_at timestamptz,sku text,"position" integer,
  product_id uuid,product_name text,status text,bytes bigint)
language sql stable security definer set search_path=public,pg_temp as $$
  with objects as (
    select o.name as path,o.id as object_id,o.updated_at,
      split_part(o.name,'/',1) as sku,
      substring(split_part(o.name,'/',2) from length(split_part(o.name,'/',1))+2) as suffix,
      o.metadata
    from storage.objects o where o.bucket_id='product-images'
  ), parsed as (
    select *,case when suffix ~ '^[0-9]{2,8}\.webp$' then split_part(suffix,'.',1)::integer end as "position"
    from objects
  ), checked as (
    select *,coalesce("position">0 and sku ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$'
      and sku !~* '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$'
      and path=sku||'/'||sku||'_'||lpad("position"::text,greatest(2,length("position"::text)),'0')||'.webp'
      and metadata->>'mimetype'='image/webp',false) as valid
    from parsed
  )
  select c.path,c.object_id,c.updated_at,c.sku,c."position",
    coalesce(l.product_id,n.product_id,p.id),coalesce(owner.name_ka,p.name_ka),
    case when l.product_id is not null or n.product_id is not null then 'assigned'
      when not c.valid then 'invalid' when p.id is null then 'unmatched' else 'ready' end,
    case when c.metadata->>'size' ~ '^[0-9]{1,12}$' then (c.metadata->>'size')::bigint end
  from checked c
  left join public.product_image_storage_links l on l.storage_path=c.path
  left join public.product_owned_images n on n.storage_path=c.path
  left join public.products p on p.sku=c.sku
  left join public.products owner on owner.id=coalesce(l.product_id,n.product_id)
$$;

create function public.list_product_media_library(p_search text default '',p_status text default 'all',p_page integer default 1)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_result jsonb;
begin
  if p_status is null or p_status not in ('all','assigned','ready','unmatched','invalid')
    or p_page is null or p_page not between 1 and 100000 or length(coalesce(p_search,''))>120 then
    raise exception 'INVALID_LIBRARY_FILTER';
  end if;
  with all_rows as materialized(select * from public.product_media_library_rows()),
  filtered as materialized(
    select * from all_rows where (p_status='all' or status=p_status)
      and (coalesce(p_search,'')='' or strpos(lower(path),lower(p_search))>0
        or strpos(lower(coalesce(product_name,'')),lower(p_search))>0)
  ), page_rows as (
    select * from filtered order by sku,"position" nulls last,path limit 48 offset ((p_page-1)*48)
  )
  select jsonb_build_object('total',(select count(*) from filtered),'page',p_page,
    'counts',(select jsonb_build_object('all',count(*),'assigned',count(*) filter(where status='assigned'),
      'ready',count(*) filter(where status='ready'),'unmatched',count(*) filter(where status='unmatched'),
      'invalid',count(*) filter(where status='invalid')) from all_rows),
    'rows',(select coalesce(jsonb_agg(to_jsonb(r) order by r.sku,r."position" nulls last,r.path),'[]'::jsonb) from page_rows r))
  into v_result;
  return v_result;
end $$;

-- Only explicitly reviewed rows, with exact object version and product identity.
-- All selected links commit together or none do.
create function public.attach_product_media_library(p_items jsonb,p_by text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_count integer; v_selected integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'INVALID_MEDIA_SELECTION'; end if;
  v_selected:=jsonb_array_length(p_items);
  if v_selected not between 1 and 48 or nullif(btrim(p_by),'') is null then raise exception 'INVALID_MEDIA_SELECTION'; end if;
  if (select count(distinct x->>'path') from jsonb_array_elements(p_items) x)<>v_selected then
    raise exception 'DUPLICATE_MEDIA_SELECTION';
  end if;
  lock table public.products,public.product_images,public.product_owned_images,public.product_image_storage_links in share row exclusive mode;
  perform 1 from storage.objects o where o.bucket_id='product-images'
    and o.id in(select (x->>'object_id')::uuid from jsonb_array_elements(p_items) x) for share;
  select count(*) into v_count from jsonb_array_elements(p_items) x
    join public.product_media_library_rows() r on r.path=x->>'path'
      and r.object_id=(x->>'object_id')::uuid and r.updated_at is not distinct from (x->>'updated_at')::timestamptz
      and r.product_id=(x->>'product_id')::uuid and r.status='ready';
  if v_count<>v_selected then raise exception 'MEDIA_SELECTION_CHANGED: refresh library and review again'; end if;
  insert into public.product_owned_images(product_id,storage_path,"position")
    select r.product_id,r.path,r."position" from public.product_media_library_rows() r
      join jsonb_array_elements(p_items) x on r.path=x->>'path' where r.status='ready';
  get diagnostics v_count=row_count;
  if v_count<>v_selected then raise exception 'MEDIA_SELECTION_CHANGED'; end if;
  insert into public.audit_log(entity_type,entity_id,action,field,new_value,changed_by,reason)
    select 'product',x->>'product_id','IMPORT','storage_images',x->>'path',p_by,'Media library assignment'
      from jsonb_array_elements(p_items) x;
  return jsonb_build_object('attached',v_count);
end $$;
revoke all on function public.product_media_library_rows() from public,anon,authenticated;
revoke all on function public.list_product_media_library(text,text,integer) from public,anon,authenticated;
revoke all on function public.attach_product_media_library(jsonb,text) from public,anon,authenticated;
grant execute on function public.list_product_media_library(text,text,integer) to service_role;
grant execute on function public.attach_product_media_library(jsonb,text) to service_role;
