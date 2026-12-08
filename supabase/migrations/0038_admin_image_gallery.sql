-- =====================================================================
-- 0038 — MORE THAN ONE HAND-SET PHOTOGRAPH
-- Enza Home Georgia · owner's request, 2026-11-21
--
-- 0031 gave a product ONE hand-set picture (`admin_image_url`), shown ahead
-- of whatever the brand published. The owner's actual need is a small
-- gallery: three or more photographs taken in the showroom, in an order they
-- choose, the first one being the shot every card and listing uses.
--
-- 🔴 THE CATALOGUE'S OWN PHOTOGRAPHS ARE STILL NOT TOUCHED. `product_images`
-- remains the record of what the brand published; the hand-set list goes in
-- FRONT of it, exactly as the single picture did. Nothing is deleted by
-- adding or removing one of these, so „undo" never needs a backup.
--
-- 🔴 `admin_image_url` IS NO LONGER WRITTEN BY HAND. It stays — the bulk
-- photo import, the unified import and `withAdminImage` all read it — but a
-- trigger now keeps it equal to `admin_image_urls[1]`, so the two cannot
-- disagree. The array is the source of truth; the scalar is its first element.
-- A direct `update products set admin_image_url = …` is therefore IGNORED
-- (the trigger overwrites it): write the array.
--
-- 🔴 THE VALIDATION IS IN THE TRIGGER, NOT A CHECK CONSTRAINT. A check that
-- says „every element is https and short enough" needs `unnest`, and a CHECK
-- may not contain a subquery. Putting it in the same function that keeps the
-- scalar in step means one place states both rules and neither can be applied
-- without the other.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. the column
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists admin_image_urls text[] not null default '{}';

comment on column public.products.admin_image_urls is
  'Photographs set by hand, in the order the panel shows them. [0] is the main shot and is mirrored into admin_image_url by the products_sync_admin_images trigger. Shown AHEAD of product_images, which is never modified. Admin only, so no importer can replace them. {} = use product_images as they are.';

-- ---------------------------------------------------------------------
-- 2. the single picture becomes the first of the list
--
-- Runs before the trigger exists, so an existing hand-set photograph is
-- carried over as element one rather than being silently dropped the next
-- time anything updates the row.
-- ---------------------------------------------------------------------
update public.products
   set admin_image_urls = array[admin_image_url]
 where admin_image_url is not null
   and coalesce(array_length(admin_image_urls, 1), 0) = 0;

-- ---------------------------------------------------------------------
-- 3. the rules, stated once
-- ---------------------------------------------------------------------
create or replace function public.products_sync_admin_images()
returns trigger
language plpgsql
as $$
declare
  u text;
  n int;
begin
  new.admin_image_urls := coalesce(new.admin_image_urls, '{}');
  n := coalesce(array_length(new.admin_image_urls, 1), 0);

  -- a gallery, not a dumping ground: the product page draws every one of them
  if n > 12 then
    raise exception 'TOO_MANY_IMAGES: % (max 12)', n;
  end if;

  foreach u in array new.admin_image_urls loop
    if u is null or u !~ '^https://\S' then
      raise exception 'BAD_IMAGE_URL: %', coalesce(u, '(null)');
    end if;
    if length(u) > 600 then
      raise exception 'IMAGE_URL_TOO_LONG: % characters', length(u);
    end if;
  end loop;

  -- the same picture twice would appear twice in the carousel
  if n <> (select count(distinct x) from unnest(new.admin_image_urls) x) then
    raise exception 'DUPLICATE_IMAGE_URL';
  end if;

  -- the scalar is the first element, always and only
  new.admin_image_url := new.admin_image_urls[1];
  return new;
end;
$$;

comment on function public.products_sync_admin_images() is
  'Validates products.admin_image_urls and mirrors its first element into products.admin_image_url. The array is the source of truth; writing the scalar directly has no effect.';

drop trigger if exists products_sync_admin_images on public.products;
create trigger products_sync_admin_images
  before insert or update on public.products
  for each row execute function public.products_sync_admin_images();
