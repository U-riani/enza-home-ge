-- A verified copy of an existing catalogue/admin image, not a replacement
-- of the original URL or its provenance. Read access follows product RLS.
create table public.product_image_storage_links (
  product_id uuid not null references public.products(id) on delete cascade,
  source_url text not null check (source_url ~ '^https://'),
  storage_path text not null check (
    storage_path ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,100}/[A-Za-z0-9][A-Za-z0-9_-]{0,100}_[0-9]{2,}\.webp$'
    and split_part(storage_path, '/', 2) like split_part(storage_path, '/', 1) || '\_%' escape '\'
    and left(split_part(storage_path, '/', 2), length(split_part(storage_path, '/', 1)) + 1)
        = split_part(storage_path, '/', 1) || '_'
    and substring(split_part(storage_path, '/', 2) from length(split_part(storage_path, '/', 1)) + 2)
        ~ '^[0-9]{2,}\.webp$'
  ),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  primary key (product_id, source_url),
  unique (storage_path)
);
alter table public.product_image_storage_links enable row level security;
create policy product_image_storage_links_public_read
on public.product_image_storage_links for select to anon, authenticated
using (exists (select 1 from public.products p
  where p.id = product_image_storage_links.product_id and p.is_visible and p.is_active));
revoke all on public.product_image_storage_links from public, anon, authenticated;
grant select on public.product_image_storage_links to anon, authenticated;
grant select, insert, update, delete on public.product_image_storage_links to service_role;
comment on table public.product_image_storage_links is
  'Verified storage copies of existing gallery URLs. Paths are relative to product-images, not a project hostname. Existing admin gallery ordering remains authoritative.';
