-- Public delivery of product marketing images; writes remain server-only.
-- No product URL or editorial/Vercel Blob migration is performed here.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 4194304, array['image/webp'])
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'product-images' and name = 'product-images'
      and public is true and file_size_limit = 4194304
      and allowed_mime_types = array['image/webp']::text[]
  ) then
    raise exception 'Existing product-images bucket differs from required configuration; review manually';
  end if;
end $$;
-- Do not grant INSERT/UPDATE/DELETE to anon/authenticated.
-- Existing storage-wide policies must be reviewed before production rollout.
