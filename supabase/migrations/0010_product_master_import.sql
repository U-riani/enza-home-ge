-- =====================================================================
-- 0010 — PRODUCT MASTER IMPORT
-- Enza Home Georgia · specification §8, §9, §10, §37, §48
--
-- Two things are missing today and this migration is the home for both:
--
--   1. There is NO way to import the Product Master. The admin can upload a
--      price list, a stock file and an MTS/MTO file — and nothing that
--      carries product identity, names, categories or SEO.
--
--   2. `apex_product_code` is empty on all 4,355 products. It is the ONLY
--      key the specification allows between APEX and the website (§10), so
--      until it is filled the ERP integration has nothing to join on. This
--      import is how it gets filled.
--
-- WHY A STAGING TABLE. §9 asks for validation and a preview before anything
-- is committed. Rows are uploaded into `import_rows` first, classified by
-- the database, shown to the admin, and only applied on a second, explicit
-- action. The classification the admin approves is therefore computed from
-- the same rows that will be written — not from a guess made in a browser.
--
-- WHAT THIS IMPORT DELIBERATELY DOES NOT TOUCH: prices. A price reaches the
-- storefront only through a published pricing version (migration 0003), and
-- a spreadsheet of product attributes is not that. Mixing the two would put
-- an unconfirmed number one careless column away from a customer.
-- =====================================================================

create table public.import_batches (
  id          uuid primary key default gen_random_uuid(),
  kind        text        not null default 'PRODUCT_MASTER',
  file_name   text        not null,
  mode        text        not null default 'partial',
  status      text        not null default 'STAGED',
  uploaded_by text        not null,
  rows_total     integer not null default 0,
  rows_created   integer not null default 0,
  rows_updated   integer not null default 0,
  rows_unchanged integer not null default 0,
  rows_invalid   integer not null default 0,
  rows_duplicate integer not null default 0,
  note        text,
  created_at  timestamptz not null default now(),
  applied_at  timestamptz,

  constraint import_batches_kind_known   check (kind in ('PRODUCT_MASTER')),
  constraint import_batches_mode_known   check (mode in ('full', 'partial')),
  constraint import_batches_status_known check (status in ('STAGED', 'APPLIED', 'CANCELLED'))
);

comment on table public.import_batches is
  'One uploaded Product Master file. STAGED until an admin applies it; never applied twice.';

create index import_batches_recent_idx on public.import_batches (created_at desc);

create table public.import_rows (
  id         uuid primary key default gen_random_uuid(),
  batch_id   uuid    not null references public.import_batches(id) on delete cascade,
  row_number integer not null,
  /** the row exactly as the spreadsheet gave it, for diagnosing a rejection */
  raw        jsonb   not null default '{}'::jsonb,

  sku               text,
  apex_product_code text,
  barcode           text,
  name_ka           text,
  subtitle_ka       text,
  description_ka    text,
  brand             text,
  material          text,
  colour_ka         text,
  category_slug     text,
  subcategory_slugs text[],
  seo_title         text,
  seo_description   text,
  is_visible        boolean,
  is_active         boolean,
  image_urls        text[],

  /** set by preview: created | updated | unchanged | invalid | duplicate */
  status  text,
  message text,

  constraint import_rows_status_known
    check (status is null or status in ('created','updated','unchanged','invalid','duplicate'))
);

create index import_rows_batch_idx on public.import_rows (batch_id, row_number);

-- Neither table is customer data, but both are admin-only: no policy at all,
-- so only the service role (behind the admin password) can see them.
alter table public.import_batches enable row level security;
alter table public.import_rows    enable row level security;

-- ---------------------------------------------------------------------
-- classification
-- ---------------------------------------------------------------------
create or replace function public.preview_product_master(p_batch uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_counts jsonb;
begin
  -- a row with no SKU cannot be matched to anything: §9 is explicit that the
  -- key is a stable identifier and never the product name
  update public.import_rows r
     set status = 'invalid',
         message = 'SKU არ არის მითითებული'
   where r.batch_id = p_batch and (r.sku is null or btrim(r.sku) = '');

  -- the same SKU twice in one file: the first occurrence is the one applied
  update public.import_rows r
     set status = 'duplicate',
         message = 'SKU ფაილში ორჯერ გვხვდება — გამოყენებული იქნება პირველი'
    from (
      select id, row_number() over (partition by sku order by row_number) as seq
        from public.import_rows
       where batch_id = p_batch and status is null
    ) d
   where r.id = d.id and d.seq > 1;

  -- rows whose SKU is not in the catalogue yet
  update public.import_rows r
     set status = 'created'
   where r.batch_id = p_batch and r.status is null
     and not exists (select 1 from public.products p where p.sku = btrim(r.sku));

  -- rows that would change something
  update public.import_rows r
     set status = 'updated'
    from public.products p
   where r.batch_id = p_batch and r.status is null and p.sku = btrim(r.sku)
     and (
          (r.apex_product_code is not null and r.apex_product_code is distinct from p.apex_product_code)
       or (r.barcode        is not null and r.barcode        is distinct from p.barcode)
       or (r.name_ka        is not null and r.name_ka        is distinct from p.name_ka)
       or (r.subtitle_ka    is not null and r.subtitle_ka    is distinct from p.subtitle_ka)
       or (r.description_ka is not null and r.description_ka is distinct from p.description_ka)
       or (r.brand          is not null and r.brand          is distinct from p.brand)
       or (r.material       is not null and r.material       is distinct from p.material)
       or (r.colour_ka      is not null and r.colour_ka      is distinct from p.colour_ka)
       or (r.seo_title      is not null and r.seo_title      is distinct from p.seo_title)
       or (r.seo_description is not null and r.seo_description is distinct from p.seo_description)
       or (r.is_visible     is not null and r.is_visible     is distinct from p.is_visible)
       or (r.is_active      is not null and r.is_active      is distinct from p.is_active)
       or (r.subcategory_slugs is not null and r.subcategory_slugs is distinct from p.subcategory_slugs)
       or (r.category_slug  is not null and r.category_slug is distinct from
             (select c.slug from public.product_categories c where c.id = p.category_id))
     );

  -- whatever is left matched a product and changes nothing
  update public.import_rows
     set status = 'unchanged'
   where batch_id = p_batch and status is null;

  -- `apex_product_code` carries a UNIQUE index (partial, where not null), so
  -- the same code on two rows — or on a row whose SKU belongs to a different
  -- product — would abort the whole apply with a constraint violation. Caught
  -- here instead, where the admin can see which row is wrong.
  update public.import_rows r
     set status = 'invalid',
         message = 'APEX კოდი ფაილში ორჯერ გვხვდება: ' || r.apex_product_code
    from (
      select id, row_number() over (partition by btrim(apex_product_code) order by row_number) seq
        from public.import_rows
       where batch_id = p_batch
         and apex_product_code is not null and btrim(apex_product_code) <> ''
         and status in ('created','updated')
    ) d
   where r.id = d.id and d.seq > 1;

  update public.import_rows r
     set status = 'invalid',
         message = 'APEX კოდი სხვა პროდუქტზეა მიბმული: ' || r.apex_product_code
   where r.batch_id = p_batch
     and r.status in ('created','updated')
     and r.apex_product_code is not null and btrim(r.apex_product_code) <> ''
     and exists (
       select 1 from public.products p
        where p.apex_product_code = btrim(r.apex_product_code)
          and p.sku is distinct from btrim(r.sku));

  -- a named category that does not exist is an error, not a silent skip
  update public.import_rows r
     set status = 'invalid',
         message = 'კატეგორია ვერ მოიძებნა: ' || r.category_slug
   where r.batch_id = p_batch
     and r.category_slug is not null and btrim(r.category_slug) <> ''
     and not exists (select 1 from public.product_categories c where c.slug = r.category_slug);

  select jsonb_build_object(
      'total',     count(*),
      'created',   count(*) filter (where status = 'created'),
      'updated',   count(*) filter (where status = 'updated'),
      'unchanged', count(*) filter (where status = 'unchanged'),
      'invalid',   count(*) filter (where status = 'invalid'),
      'duplicate', count(*) filter (where status = 'duplicate'))
    into v_counts
    from public.import_rows where batch_id = p_batch;

  update public.import_batches
     set rows_total     = (v_counts->>'total')::int,
         rows_created   = (v_counts->>'created')::int,
         rows_updated   = (v_counts->>'updated')::int,
         rows_unchanged = (v_counts->>'unchanged')::int,
         rows_invalid   = (v_counts->>'invalid')::int,
         rows_duplicate = (v_counts->>'duplicate')::int
   where id = p_batch;

  return v_counts;
end;
$$;

-- ---------------------------------------------------------------------
-- application
--
-- Every column follows the same rule: a blank cell leaves the existing value
-- alone. A spreadsheet that omits `description` must not erase 4,355
-- descriptions, and an importer that cannot express "no change" is an
-- importer that destroys data on its first partial file.
-- ---------------------------------------------------------------------
create or replace function public.apply_product_master(p_batch uuid, p_by text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_created integer := 0;
  v_updated integer := 0;
begin
  select status into v_status from public.import_batches where id = p_batch;
  if v_status is null then
    raise exception 'BATCH_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_status <> 'STAGED' then
    -- applying twice would write a second set of history rows for changes
    -- that already happened
    raise exception 'BATCH_NOT_STAGED' using errcode = 'P0001';
  end if;

  -- ---- history first, while the old values are still readable ----------
  insert into public.audit_log (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  select 'product', p.id::text, 'IMPORT', f.field, f.old_value, f.new_value, p_by,
         'Product Master import'
    from public.import_rows r
    join public.products p on p.sku = btrim(r.sku)
   cross join lateral (values
      ('apex_product_code', p.apex_product_code, r.apex_product_code),
      ('barcode',           p.barcode,           r.barcode),
      ('name_ka',           p.name_ka,           r.name_ka),
      ('subtitle_ka',       p.subtitle_ka,       r.subtitle_ka),
      ('description_ka',    p.description_ka,    r.description_ka),
      ('brand',             p.brand,             r.brand),
      ('material',          p.material,          r.material),
      ('colour_ka',         p.colour_ka,         r.colour_ka),
      ('seo_title',         p.seo_title,         r.seo_title),
      ('seo_description',   p.seo_description,   r.seo_description),
      ('is_visible',        p.is_visible::text,  r.is_visible::text),
      ('is_active',         p.is_active::text,   r.is_active::text)
   ) as f(field, old_value, new_value)
   where r.batch_id = p_batch and r.status = 'updated'
     and f.new_value is not null and f.new_value is distinct from f.old_value;

  -- ---- update the products the file matched ----------------------------
  update public.products p
     set apex_product_code = coalesce(nullif(btrim(r.apex_product_code), ''), p.apex_product_code),
         barcode           = coalesce(nullif(btrim(r.barcode), ''),           p.barcode),
         name_ka           = coalesce(nullif(btrim(r.name_ka), ''),           p.name_ka),
         subtitle_ka       = coalesce(nullif(btrim(r.subtitle_ka), ''),       p.subtitle_ka),
         description_ka    = coalesce(nullif(btrim(r.description_ka), ''),    p.description_ka),
         brand             = coalesce(nullif(btrim(r.brand), ''),             p.brand),
         material          = coalesce(nullif(btrim(r.material), ''),          p.material),
         colour_ka         = coalesce(nullif(btrim(r.colour_ka), ''),         p.colour_ka),
         seo_title         = coalesce(nullif(btrim(r.seo_title), ''),         p.seo_title),
         seo_description   = coalesce(nullif(btrim(r.seo_description), ''),   p.seo_description),
         is_visible        = coalesce(r.is_visible, p.is_visible),
         is_active         = coalesce(r.is_active,  p.is_active),
         subcategory_slugs = coalesce(r.subcategory_slugs, p.subcategory_slugs),
         category_id       = coalesce(
             (select c.id from public.product_categories c where c.slug = r.category_slug),
             p.category_id),
         updated_at = now()
    from public.import_rows r
   where r.batch_id = p_batch and r.status = 'updated' and p.sku = btrim(r.sku);
  get diagnostics v_updated = row_count;

  -- ---- create the ones the catalogue did not have ----------------------
  -- A new product is created HIDDEN. A row in a spreadsheet is not a
  -- decision to publish; the admin turns it on once it has images and a
  -- price, the same way the 1,151 imageless products were hidden.
  insert into public.products (
    slug, sku, apex_product_code, barcode, name_ka, subtitle_ka, description_ka,
    brand, material, colour_ka, seo_title, seo_description,
    category_id, subcategory_slugs, is_visible, is_active, source_name)
  select
    -- The slug is the product's permanent URL, and `products_slug_format`
    -- allows only [a-z0-9-]. A Georgian name leaves nothing behind that
    -- filter, so the SKU — which every row must have — carries the slug, with
    -- the Latin part of the name in front of it when there is one.
    -- `coalesce(... || '-', '')` and not `x || '-'`: concatenating NULL yields
    -- NULL, which is how the first attempt produced a slug of nothing at all.
    coalesce(
      nullif(trim(both '-' from
        regexp_replace(lower(coalesce(r.name_ka, '')), '[^a-z0-9]+', '-', 'g')), '') || '-',
      '')
    || trim(both '-' from regexp_replace(lower(btrim(r.sku)), '[^a-z0-9]+', '-', 'g')),
    btrim(r.sku),
    nullif(btrim(r.apex_product_code), ''),
    nullif(btrim(r.barcode), ''),
    coalesce(nullif(btrim(r.name_ka), ''), btrim(r.sku)),
    nullif(btrim(r.subtitle_ka), ''),
    nullif(btrim(r.description_ka), ''),
    nullif(btrim(r.brand), ''),
    nullif(btrim(r.material), ''),
    nullif(btrim(r.colour_ka), ''),
    nullif(btrim(r.seo_title), ''),
    nullif(btrim(r.seo_description), ''),
    (select c.id from public.product_categories c where c.slug = r.category_slug),
    coalesce(r.subcategory_slugs, '{}'::text[]),
    false,
    coalesce(r.is_active, true),
    'product-master-import'
    from public.import_rows r
   where r.batch_id = p_batch and r.status = 'created'
   on conflict (sku) do nothing;
  get diagnostics v_created = row_count;

  insert into public.audit_log (entity_type, entity_id, action, field, new_value, changed_by, reason)
  select 'product', p.id::text, 'CREATE', 'sku', p.sku, p_by, 'Product Master import'
    from public.import_rows r
    join public.products p on p.sku = btrim(r.sku)
   where r.batch_id = p_batch and r.status = 'created';

  update public.import_batches
     set status = 'APPLIED', applied_at = now()
   where id = p_batch;

  insert into public.audit_log (entity_type, entity_id, action, field, new_value, changed_by, reason)
  values ('import_batch', p_batch::text, 'APPLY', 'status', 'APPLIED', p_by,
          'Product Master import applied');

  return jsonb_build_object('created', v_created, 'updated', v_updated);
end;
$$;

-- Admin-only: these run with the service role, never from a visitor's key.
revoke all on function public.preview_product_master(uuid) from public, anon, authenticated;
revoke all on function public.apply_product_master(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- how ready the APEX join is (§10)
--
-- The ERP integration cannot begin while `apex_product_code` is empty: it is
-- the only key the specification permits between the two systems. This view
-- is what the import screen reports, so the gap is visible before anyone
-- schedules the integration work.
-- ---------------------------------------------------------------------
create or replace view public.v_apex_coverage
  with (security_invoker = true) as
select
  count(*)::int                                                   as products,
  count(apex_product_code)::int                                   as with_apex_code,
  count(barcode)::int                                             as with_barcode,
  count(*) filter (where is_visible and apex_product_code is null)::int
                                                                  as visible_without_apex_code
from public.products;

comment on view public.v_apex_coverage is
  'Readiness of the APEX ↔ website product key. Admin-only: security_invoker, and the public roles cannot read products this way.';
