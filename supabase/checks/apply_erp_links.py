# -*- coding: utf-8 -*-
"""
Applies the ERP export to the website database: warehouses (§11) and the
product link (§10).

It does NOT touch stock. The quantities go through `/admin/stock`, which runs
`apply_stock_sync` with a dry run, the §18/§19 guarantees and the §45 journal
entry — rebuilding that write path here would be a second implementation of
the one thing this project has been careful to keep single.

What it writes:

  · `warehouses`  — the 12 ERP warehouses, with `is_sellable_online` true for
    the six the owner agreed on (five shops + General Lilo). Transit and the
    four "temporary / inventory count" warehouses are created but not
    sellable: the stock table should hold the truth, and availability filters.
  · `products.apex_product_code` — our SKU's ERP product_id, which is what
    §10 calls the only permitted link between the two systems. Until this
    runs, the sync has nothing to match: `apex_product_code` is filled on 0
    of 4,355 products.

Ids are handled as text throughout, as the owner's documentation requires:
nothing is cast, padded or stripped, and every value is passed through a
quoted SQL literal rather than interpolated as a number.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/apply_erp_links.py [--apply]
"""
import csv
import json
import os
import sys
import urllib.error
import urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "erp-sync", "out")

if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(query):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{REF}/database/query",
        data=json.dumps({"query": query}).encode("utf-8"),
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as res:
            return json.loads(res.read().decode("utf-8") or "null")
    except urllib.error.HTTPError as err:
        sys.exit(f"query failed ({err.code}): {err.read().decode('utf-8', 'replace')[:600]}")


def lit(value):
    """A text literal. Every id reaches SQL as text, quoted, never as a number."""
    return "'" + str(value).replace("'", "''") + "'"


def read(name):
    with open(os.path.join(OUT, name), encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


warehouses = read("warehouses.csv")
links = read("product-links.csv")
print(f"export: {len(warehouses)} warehouses, {len(links)} product links")

# ---------------------------------------------------------------------
# what is there now
# ---------------------------------------------------------------------
before = sql("""
select (select count(*) from public.warehouses)::int                         as warehouses,
       (select count(*) from public.warehouses where is_sellable_online)::int as sellable,
       (select count(*) from public.products)::int                           as products,
       (select count(apex_product_code) from public.products)::int           as linked,
       (select count(*) from public.inventory)::int                          as inventory_rows
""")[0]
print("before:", before)

# ---------------------------------------------------------------------
# which of the exported links actually point at a product we have, and
# which would collide with the unique index on apex_product_code
# ---------------------------------------------------------------------
pairs = [(row["sku"], row["apex_product_code"]) for row in links]
values = ", ".join(f"({lit(sku)}, {lit(code)})" for sku, code in pairs)

check = sql(f"""
with incoming(sku, apex_product_code) as (values {values})
select
  (select count(*) from incoming i join public.products p on p.sku = i.sku)::int        as matched,
  (select count(*) from incoming i left join public.products p on p.sku = i.sku
     where p.id is null)::int                                                           as sku_not_in_catalogue,
  (select count(*) from incoming i join public.products p on p.sku = i.sku
     where p.apex_product_code is distinct from i.apex_product_code)::int               as would_change,
  (select count(*) from incoming i join public.products p on p.sku = i.sku
     where p.apex_product_code = i.apex_product_code)::int                              as already_correct,
  (select count(*) from incoming i join public.products p
       on p.apex_product_code = i.apex_product_code and p.sku <> i.sku)::int             as collides_with_other_product
""")[0]
print("link check:", check)

if check["collides_with_other_product"]:
    sys.exit(
        "refusing to write: an exported ERP id is already on a DIFFERENT product.\n"
        "`products_apex_product_code_key` is unique, so this needs a human decision."
    )

if not APPLY:
    print("\ndry run — nothing was written. Re-run with --apply.")
    print(f"would create/update {len(warehouses)} warehouses "
          f"({sum(1 for w in warehouses if w['is_sellable_online'] == 'true')} sellable)")
    print(f"would set apex_product_code on {check['would_change']} products")
    print(f"{check['sku_not_in_catalogue']} exported links have no product with that SKU here")
    sys.exit(0)

# ---------------------------------------------------------------------
# §11 warehouses — created once, then kept in step with the ERP's names
# ---------------------------------------------------------------------
rows = ", ".join(
    f"({lit(w['warehouse_id'])}, {lit(w['warehouse_name'])}, "
    f"{'true' if w['is_sellable_online'] == 'true' else 'false'})"
    for w in warehouses
)
sql(f"""
insert into public.warehouses (apex_warehouse_code, name, is_sellable_online)
select * from (values {rows}) as v(code, name, sellable)
on conflict (apex_warehouse_code) do update
   set name = excluded.name,
       is_sellable_online = excluded.is_sellable_online
""")
print("warehouses written")

# ---------------------------------------------------------------------
# §10 the link, in one statement so it cannot land half-applied
# ---------------------------------------------------------------------
sql(f"""
with incoming(sku, apex_product_code) as (values {values})
update public.products p
   set apex_product_code = i.apex_product_code
  from incoming i
 where p.sku = i.sku
   and p.apex_product_code is distinct from i.apex_product_code
""")
print("product links written")

after = sql("""
select (select count(*) from public.warehouses)::int                         as warehouses,
       (select count(*) from public.warehouses where is_sellable_online)::int as sellable,
       (select count(*) from public.products)::int                           as products,
       (select count(apex_product_code) from public.products)::int           as linked,
       (select count(*) from public.inventory)::int                          as inventory_rows
""")[0]
print("after :", after)

print("\nnext: load erp-sync/out/stock-feed.csv in /admin/stock — check the dry run,")
print("then apply. That path writes apex_quantity and last_apex_sync_at only (§18),")
print("leaves reservations and manual corrections untouched (§16, §19), and records")
print("the run in the integration journal (§45).")
