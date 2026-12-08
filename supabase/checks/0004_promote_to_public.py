# -*- coding: utf-8 -*-
"""
Promotes the verified staging catalogue into `public`.

Everything already lives in the database, so this is pure server-side SQL —
nothing is uploaded again. Primary keys are copied verbatim, which keeps every
foreign key (parent_id, category_id, product_id, version_id) consistent for
free and means a staging id and its public counterpart are the same row.

Runs inside one transaction: either the whole catalogue lands or none of it.
Re-runnable — public is truncated first.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0004_promote_to_public.py [--apply]
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv
if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(q):
    for attempt in range(5):
        req = urllib.request.Request(
            f"https://api.supabase.com/v1/projects/{REF}/database/query",
            data=json.dumps({"query": q}).encode(),
            headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"},
            method="POST")
        try:
            return json.loads(urllib.request.urlopen(req, timeout=300).read().decode())
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 4:
                time.sleep(25 * (attempt + 1))
                continue
            raise RuntimeError(f"{e.code}: {e.read(800).decode('utf-8', 'ignore')}")


PROMOTE = """
begin;

truncate public.product_prices,
         public.price_versions,
         public.product_attributes,
         public.product_images,
         public.products,
         public.product_categories
restart identity cascade;

-- 1. categories — parents first, then children (self-referencing FK)
insert into public.product_categories
  (id, parent_id, slug, label_ka, sort_order, is_active, created_at, updated_at)
select id, parent_id, slug, label_ka, sort_order, is_active, created_at, updated_at
from staging.product_categories where parent_id is null;

insert into public.product_categories
  (id, parent_id, slug, label_ka, sort_order, is_active, created_at, updated_at)
select id, parent_id, slug, label_ka, sort_order, is_active, created_at, updated_at
from staging.product_categories where parent_id is not null;

-- 2. products — staging-only columns (origin, source_category,
--    source_subcategory) are deliberately left behind; they were scaffolding
--    for the diff, not catalogue data.
insert into public.products
  (id, slug, sku, barcode, apex_product_code, name_ka, subtitle_ka, description_ka,
   brand, collection, material, colour_ka, category_id, subcategory_slugs,
   is_visible, is_active, is_new, is_featured, badge_ka, seo_title, seo_description,
   source_name, discontinued, created_at, updated_at)
select
   id, slug, sku, barcode, apex_product_code, name_ka, subtitle_ka, description_ka,
   brand, collection, material, colour_ka, category_id, subcategory_slugs,
   is_visible, is_active, is_new, is_featured, badge_ka, seo_title, seo_description,
   source_name, discontinued, created_at, updated_at
from staging.products;

-- 3. images
insert into public.product_images
  (id, product_id, url, alt_ka, sort_order, is_primary, source, created_at, updated_at)
select id, product_id, url, alt_ka, sort_order, is_primary, source, created_at, updated_at
from staging.product_images;

-- 4. attributes
insert into public.product_attributes
  (id, product_id, group_name, key_ka, value_ka, unit, sort_order, created_at, updated_at)
select id, product_id, group_name, key_ka, value_ka, unit, sort_order, created_at, updated_at
from staging.product_attributes;

-- 5. pricing — versions first, then rows. Promoted as SUPERSEDED on purpose:
--    activation is a separate, deliberate act.
insert into public.price_versions
  (id, file_name, mode, status, published_by, published_at, restored_from,
   rows_in_file, rows_published, rows_skipped, rows_blocked, note)
select id, file_name, mode, 'SUPERSEDED', published_by, published_at, restored_from,
       rows_in_file, rows_published, rows_skipped, rows_blocked, note
from staging.price_versions;

insert into public.product_prices
  (id, version_id, product_id, sku, price, old_price, currency, source_row, created_at)
select id, version_id, product_id, sku, price, old_price, currency, source_row, created_at
from staging.product_prices;

-- 6. audit
insert into public.audit_log (entity_type, entity_id, action, field, new_value, changed_by, reason)
select 'catalogue', 'public', 'PROMOTE', 'products',
       (select count(*)::text from public.products),
       'owner-approved-migration',
       'promoted the verified staging catalogue into public';

commit;
"""


def main():
    print("=" * 70)
    print("PROMOTE staging → public")
    print("=" * 70)

    print("\n  source (staging):")
    for x in sql("""select 'products' t, count(*) n from staging.products
       union all select 'product_categories', count(*) from staging.product_categories
       union all select 'product_images', count(*) from staging.product_images
       union all select 'product_attributes', count(*) from staging.product_attributes
       union all select 'price_versions', count(*) from staging.price_versions
       union all select 'product_prices', count(*) from staging.product_prices order by 1;"""):
        print(f"    {x['t']:<22}{x['n']}")

    print("\n  destination (public), before:")
    for x in sql("""select 'products' t, count(*) n from public.products
       union all select 'product_categories', count(*) from public.product_categories
       union all select 'product_images', count(*) from public.product_images
       union all select 'product_attributes', count(*) from public.product_attributes
       union all select 'price_versions', count(*) from public.price_versions
       union all select 'product_prices', count(*) from public.product_prices order by 1;"""):
        print(f"    {x['t']:<22}{x['n']}")

    if not APPLY:
        print("\n  dry run — pass --apply to promote")
        return

    print("\n  promoting in one transaction …")
    sql(PROMOTE)
    print("  committed")

    print("\n  destination (public), after:")
    for x in sql("""select 'products' t, count(*) n from public.products
       union all select 'product_categories', count(*) from public.product_categories
       union all select 'product_images', count(*) from public.product_images
       union all select 'product_attributes', count(*) from public.product_attributes
       union all select 'price_versions', count(*) from public.price_versions
       union all select 'product_prices', count(*) from public.product_prices order by 1;"""):
        print(f"    {x['t']:<22}{x['n']}")

    print("\n  NOTE: the pricing version landed as SUPERSEDED.")
    print("        public.v_active_prices is empty until it is activated.")


if __name__ == "__main__":
    main()
