-- Additive preparation for the component-based catalogue. Drafts MUST NOT
-- influence existing stock, price, visibility, order or reservation functions.
begin;
create table public.erp_items (
  erp_id text primary key check (length(btrim(erp_id)) between 1 and 200),
  barcode text,
  article_code text,
  inner_code text,
  name text not null check (length(btrim(name)) between 1 and 500),
  updated_at timestamptz not null default now()
);
create index erp_items_barcode_idx on public.erp_items (barcode);
create index erp_items_article_idx on public.erp_items (article_code);
create index erp_items_inner_idx on public.erp_items (inner_code);
create trigger erp_items_updated_at before update on public.erp_items
  for each row execute function public.set_updated_at();

create table public.product_mapping_drafts (
  product_id uuid primary key references public.products(id) on delete cascade,
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  updated_by text not null
);
create table public.product_component_drafts (
  product_id uuid not null references public.product_mapping_drafts(product_id) on delete cascade,
  erp_id text not null references public.erp_items(erp_id) on delete restrict,
  required_quantity integer not null check (required_quantity between 1 and 10000),
  primary key (product_id, erp_id)
);
create index product_component_drafts_erp_idx on public.product_component_drafts(erp_id);
alter table public.erp_items enable row level security;
alter table public.product_mapping_drafts enable row level security;
alter table public.product_component_drafts enable row level security;
revoke all on public.erp_items, public.product_mapping_drafts, public.product_component_drafts from public, anon, authenticated;
grant select, insert, update on public.erp_items to service_role;
grant select on public.product_mapping_drafts, public.product_component_drafts to service_role;

-- Exact identifier lookup: preserve leading zeros, show all ambiguous matches.
create function public.search_erp_items(p_query text)
returns setof public.erp_items language sql stable security invoker
set search_path = public, pg_temp as $$
  select * from public.erp_items
  where length(btrim(p_query)) between 1 and 200
    and (erp_id = btrim(p_query) or barcode = btrim(p_query)
      or article_code = btrim(p_query) or inner_code = btrim(p_query))
  order by erp_id limit 100;
$$;

create function public.get_component_draft(p_sku text)
returns jsonb language sql stable security invoker
set search_path = public, pg_temp as $$
 select jsonb_build_object(
   'revision', coalesce(d.revision, 0),
   'components', coalesce((
     select jsonb_agg(jsonb_build_object('erp_id', e.erp_id,
       'barcode', e.barcode, 'article_code', e.article_code, 'inner_code', e.inner_code,
       'name', e.name, 'required_quantity', c.required_quantity) order by e.erp_id)
     from public.product_component_drafts c join public.erp_items e using (erp_id)
     where c.product_id = p.id
   ), '[]'::jsonb))
 from public.products p left join public.product_mapping_drafts d on d.product_id = p.id
 where p.sku = p_sku;
$$;

-- Atomic replacement with optimistic concurrency. The product row lock also
-- serializes the very first draft save before the draft row exists.
create function public.save_component_draft(p_sku text, p_revision integer, p_components jsonb, p_by text)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_product uuid; v_revision integer; v_before jsonb;
begin
  if p_revision is null or p_revision < 0 or nullif(btrim(p_by), '') is null
     or p_components is null or jsonb_typeof(p_components) <> 'array' then
    raise exception 'INVALID_MAPPING';
  end if;
  if jsonb_array_length(p_components) > 100 then raise exception 'INVALID_MAPPING'; end if;
  select id into v_product from public.products where sku = p_sku for update;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
  select coalesce((select revision from public.product_mapping_drafts where product_id = v_product),0)
    into v_revision;
  if v_revision <> p_revision then raise exception 'MAPPING_CONFLICT'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_components) as t(x)
    where jsonb_typeof(x) is distinct from 'object'
      or jsonb_typeof(x->'erp_id') is distinct from 'string'
      or jsonb_typeof(x->'required_quantity') is distinct from 'number'
      or coalesce(x->>'required_quantity','') !~ '^[1-9][0-9]{0,4}$'
      or not exists (select 1 from public.erp_items e where e.erp_id = x->>'erp_id')
  ) then raise exception 'INVALID_MAPPING'; end if;
  if exists (select 1 from jsonb_array_elements(p_components) as t(x)
       where (x->>'required_quantity')::numeric > 10000)
     or (select count(distinct x->>'erp_id') from jsonb_array_elements(p_components) as t(x))
       <> jsonb_array_length(p_components) then raise exception 'INVALID_MAPPING'; end if;
  v_before := public.get_component_draft(p_sku);
  insert into public.product_mapping_drafts(product_id,revision,updated_by)
    values(v_product,v_revision+1,p_by)
    on conflict(product_id) do update set revision=excluded.revision,
       updated_by=excluded.updated_by,updated_at=now();
  delete from public.product_component_drafts where product_id=v_product;
  insert into public.product_component_drafts(product_id,erp_id,required_quantity)
    select v_product,x->>'erp_id',(x->>'required_quantity')::integer
    from jsonb_array_elements(p_components) as t(x);
  insert into public.audit_log(entity_type,entity_id,action,field,old_value,new_value,changed_by,reason)
    values('product',v_product::text,'UPDATE','erp_mapping_draft',v_before::text,
      public.get_component_draft(p_sku)::text,p_by,'Draft only; not active in checkout');
  return public.get_component_draft(p_sku);
end;
$$;
revoke all on function public.search_erp_items(text), public.get_component_draft(text),
  public.save_component_draft(text,integer,jsonb,text) from public, anon, authenticated;
grant execute on function public.search_erp_items(text), public.get_component_draft(text),
  public.save_component_draft(text,integer,jsonb,text) to service_role;
commit;
