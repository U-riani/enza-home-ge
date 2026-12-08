-- =====================================================================
-- 0003 — PRICING
-- Enza Home Georgia · Phase 3
--
-- Versioned official Georgian prices with rollback, in `public` (the real
-- schema) and mirrored in `staging` so the first load can be verified before
-- anything is promoted.
--
-- THE RULE THIS MIGRATION ENFORCES IN THE DATABASE ITSELF
-- -------------------------------------------------------
-- Only a PUBLISHED official Georgian price may ever produce a number. There
-- is no fallback: not the legacy figures in src/data/products.ts, not a
-- Turkish price, not a converted one, not a wholesale `საბითუმო ფასი`. A
-- product absent from the active version is simply unpriced, and the
-- storefront says „ფასის დაზუსტება".
--
-- Three guarantees are structural rather than conventional:
--
--   1. exactly one ACTIVE version at a time   → partial unique index
--   2. old_price must exceed price            → CHECK; a non-promotion is
--      stored as NULL instead of rendering a 0% discount
--   3. discount is DERIVED, never stored      → computed in the resolver view
--
-- Guarantee 2 is also what rejects the known-bad row: article 1420430 carries
-- ფასდაკლებული 1000 against საწყისი 999, so the database refuses it outright.
-- =====================================================================

-- ---------------------------------------------------------------------
-- price_versions — the import log and the activation switch
-- ---------------------------------------------------------------------
create table public.price_versions (
  id             uuid primary key default gen_random_uuid(),
  file_name      text        not null,
  -- provenance only: resolution never merges versions. The active version is
  -- the complete set of known prices; anything absent from it is unpriced.
  mode           text        not null default 'full',
  status         text        not null default 'SUPERSEDED',
  published_by   text        not null,
  published_at   timestamptz not null default now(),
  -- set when this version was created by restoring an earlier one
  restored_from  uuid references public.price_versions(id) on delete set null,
  rows_in_file   integer     not null default 0,
  rows_published integer     not null default 0,
  rows_skipped   integer     not null default 0,
  rows_blocked   integer     not null default 0,
  note           text,

  constraint price_versions_mode_known   check (mode in ('full', 'partial')),
  constraint price_versions_status_known check (status in ('ACTIVE', 'SUPERSEDED'))
);

comment on table public.price_versions is
  'Every published pricing version. Append-only history; activation is a status flip, never a delete.';

-- at most one ACTIVE version, enforced by the database
create unique index price_versions_single_active
  on public.price_versions (status) where status = 'ACTIVE';

create index price_versions_published_at_idx
  on public.price_versions (published_at desc);

-- ---------------------------------------------------------------------
-- product_prices — the rows of one version
-- ---------------------------------------------------------------------
create table public.product_prices (
  id          uuid primary key default gen_random_uuid(),
  version_id  uuid        not null references public.price_versions(id) on delete cascade,
  product_id  uuid        not null references public.products(id) on delete cascade,
  -- denormalised so a figure can always be traced back to a source row even
  -- if the product is later renamed or re-slugged
  sku         text        not null,
  price       numeric(12,2) not null,
  old_price   numeric(12,2),
  currency    text        not null default 'GEL',
  source_row  integer,
  created_at  timestamptz not null default now(),

  constraint product_prices_price_positive
    check (price > 0),
  -- a "discount" that is not a discount is stored as NULL rather than
  -- rendering as 0% — and a price above its own old price is rejected
  constraint product_prices_old_price_above_price
    check (old_price is null or old_price > price),
  constraint product_prices_currency_gel
    check (currency = 'GEL'),
  constraint product_prices_one_row_per_product_per_version
    unique (version_id, product_id)
);

comment on column public.product_prices.old_price is
  'The struck-through figure. NULL unless it is strictly greater than price — a non-promotion must never render as 0%.';

create index product_prices_version_idx on public.product_prices (version_id);
create index product_prices_product_idx on public.product_prices (product_id);
create index product_prices_sku_idx     on public.product_prices (sku);

-- ---------------------------------------------------------------------
-- the resolver — the ONLY thing the application may read for a price
--
-- security_invoker so the caller's RLS applies rather than the view owner's;
-- a hidden product's price must not leak through a view.
-- ---------------------------------------------------------------------
create view public.v_active_prices
with (security_invoker = true) as
select
  pp.product_id,
  pp.sku,
  pp.price,
  pp.old_price,
  pp.currency,
  -- derived, never imported: the file's own `%` column disagreed with its own
  -- figures on 45 rows, so it is recomputed here every time
  case
    when pp.old_price is not null and pp.old_price > pp.price
    then round((pp.old_price - pp.price) / pp.old_price * 100)::integer
  end as discount_percent,
  v.id          as version_id,
  v.published_at
from public.product_prices pp
join public.price_versions v
  on v.id = pp.version_id and v.status = 'ACTIVE';

comment on view public.v_active_prices is
  'The single source of a customer-facing price. A product absent here is UNPRICED — the storefront shows „ფასის დაზუსტება" and no number.';

-- ---------------------------------------------------------------------
-- publish / rollback
--
-- Activation order mirrors the Blob design that preceded this: rows land
-- first, the switch flips last, and both happen inside one transaction so the
-- site can never read a half-applied import.
-- ---------------------------------------------------------------------
create or replace function public.activate_price_version(p_version uuid, p_by text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.price_versions where id = p_version) then
    raise exception 'price version % does not exist', p_version;
  end if;

  -- demote the incumbent, promote the new one; the partial unique index
  -- guarantees there is never more than one ACTIVE even under concurrency
  update public.price_versions set status = 'SUPERSEDED' where status = 'ACTIVE';
  update public.price_versions set status = 'ACTIVE'      where id = p_version;

  insert into public.audit_log (entity_type, entity_id, action, field, new_value, changed_by, reason)
  values ('price_version', p_version::text, 'PUBLISH', 'status', 'ACTIVE', p_by,
          'pricing version activated');
end;
$$;

-- A rollback does not resurrect an old row: it copies the target version into
-- a NEW version and activates that. History stays append-only, and the
-- restored_from column records where the figures came from.
create or replace function public.rollback_price_version(p_target uuid, p_by text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new uuid;
  v_src public.price_versions%rowtype;
begin
  select * into v_src from public.price_versions where id = p_target;
  if not found then
    raise exception 'price version % does not exist', p_target;
  end if;

  insert into public.price_versions
    (file_name, mode, status, published_by, restored_from,
     rows_in_file, rows_published, rows_skipped, rows_blocked, note)
  values
    (v_src.file_name, v_src.mode, 'SUPERSEDED', p_by, p_target,
     v_src.rows_in_file, v_src.rows_published, v_src.rows_skipped, v_src.rows_blocked,
     'restored from ' || p_target::text)
  returning id into v_new;

  insert into public.product_prices (version_id, product_id, sku, price, old_price, currency, source_row)
  select v_new, product_id, sku, price, old_price, currency, source_row
  from public.product_prices where version_id = p_target;

  perform public.activate_price_version(v_new, p_by);

  insert into public.audit_log (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('price_version', v_new::text, 'ROLLBACK', 'restored_from', p_target::text, v_new::text,
          p_by, 'rolled back to an earlier pricing version');

  return v_new;
end;
$$;

-- ---------------------------------------------------------------------
-- RLS — the public may read only the prices of the ACTIVE version, and only
-- for products it is allowed to see at all.
-- ---------------------------------------------------------------------
alter table public.price_versions enable row level security;
alter table public.product_prices enable row level security;

create policy price_versions_public_read_active
  on public.price_versions for select
  to anon, authenticated
  using (status = 'ACTIVE');

create policy product_prices_public_read_active
  on public.product_prices for select
  to anon, authenticated
  using (
    exists (select 1 from public.price_versions v
            where v.id = product_prices.version_id and v.status = 'ACTIVE')
    and exists (select 1 from public.products p
                where p.id = product_prices.product_id
                  and p.is_visible and p.is_active)
  );

-- =====================================================================
-- STAGING MIRROR — same shape, attached to staging.products, so the first
-- import can be loaded and checked before any promotion to public.
-- =====================================================================
create table staging.price_versions (
  id             uuid primary key default gen_random_uuid(),
  file_name      text        not null,
  mode           text        not null default 'full',
  status         text        not null default 'SUPERSEDED',
  published_by   text        not null,
  published_at   timestamptz not null default now(),
  restored_from  uuid references staging.price_versions(id) on delete set null,
  rows_in_file   integer     not null default 0,
  rows_published integer     not null default 0,
  rows_skipped   integer     not null default 0,
  rows_blocked   integer     not null default 0,
  note           text,
  constraint staging_price_versions_mode_known   check (mode in ('full', 'partial')),
  constraint staging_price_versions_status_known check (status in ('ACTIVE', 'SUPERSEDED'))
);

create unique index staging_price_versions_single_active
  on staging.price_versions (status) where status = 'ACTIVE';

create table staging.product_prices (
  id          uuid primary key default gen_random_uuid(),
  version_id  uuid        not null references staging.price_versions(id) on delete cascade,
  product_id  uuid        not null references staging.products(id) on delete cascade,
  sku         text        not null,
  price       numeric(12,2) not null,
  old_price   numeric(12,2),
  currency    text        not null default 'GEL',
  source_row  integer,
  created_at  timestamptz not null default now(),
  constraint staging_product_prices_price_positive         check (price > 0),
  constraint staging_product_prices_old_price_above_price  check (old_price is null or old_price > price),
  constraint staging_product_prices_currency_gel           check (currency = 'GEL'),
  constraint staging_product_prices_one_row_per_version    unique (version_id, product_id)
);

create index staging_product_prices_version_idx on staging.product_prices (version_id);
create index staging_product_prices_sku_idx     on staging.product_prices (sku);

create view staging.v_active_prices
with (security_invoker = true) as
select pp.product_id, pp.sku, pp.price, pp.old_price, pp.currency,
       case when pp.old_price is not null and pp.old_price > pp.price
            then round((pp.old_price - pp.price) / pp.old_price * 100)::integer
       end as discount_percent,
       v.id as version_id, v.published_at
from staging.product_prices pp
join staging.price_versions v on v.id = pp.version_id and v.status = 'ACTIVE';
