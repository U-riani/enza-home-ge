# -*- coding: utf-8 -*-
"""
Applies 0031 and proves a hand decision survives the importers.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0031_apply_and_verify.py --apply

Without --apply it only verifies, so it is safe to run first to see where the
database stands.

WHY THIS SCRIPT MATTERS MORE THAN USUAL. The storefront reads
`effective_category_id` and `effective_subcategory_slugs` from the moment the
new code is deployed. Until this migration has run, those columns do not
exist, PostgREST answers 400 and EVERY LISTING RENDERS EMPTY. So the order is
not a preference:

    1. run this script with --apply
    2. then deploy

The checks below write through the real columns and roll themselves back, so
nothing is left behind on a product.
"""
import json, os, sys, urllib.error, urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0031_admin_catalogue_control.sql")
if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(query, allow_error=False):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{REF}/database/query",
        data=json.dumps({"query": query}).encode("utf-8"),
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        method="POST")
    try:
        with urllib.request.urlopen(req, timeout=300) as res:
            return json.loads(res.read().decode("utf-8") or "null"), None
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", "replace")
        if allow_error:
            return None, body
        sys.exit(f"query failed ({err.code}): {body[:600]}")


results = []


def check(name, got, want):
    ok = got == want
    results.append(ok)
    print(f"  {'ok  ' if ok else 'FAIL'}  {name}" + ("" if ok else f"\n        got {got!r}, want {want!r}"))


if APPLY:
    print("applying 0031 …")
    sql(open(MIGRATION, encoding="utf-8").read())
    print("  applied\n")

print("verifying:")

# ---------------------------------------------------------------- the columns
cols, _ = sql("""
select column_name, is_generated
  from information_schema.columns
 where table_schema = 'public' and table_name = 'products'
   and column_name in ('admin_category_id','admin_subcategory_slugs',
                       'admin_image_url','effective_category_id',
                       'effective_subcategory_slugs')
 order by column_name;
""")
names = [c["column_name"] for c in cols]
check("all five columns exist", len(names), 5)
gen = {c["column_name"]: c["is_generated"] for c in cols}
check("effective_category_id is generated", gen.get("effective_category_id"), "ALWAYS")
check("effective_subcategory_slugs is generated",
      gen.get("effective_subcategory_slugs"), "ALWAYS")

# ------------------------------------------------------------- nothing moved
drift, _ = sql("""
select count(*)::int as n from public.products
 where effective_category_id is distinct from category_id;
""")
check("no product has moved yet", drift[0]["n"], 0)

# ------------------------------------------------- the rule, proved by a write
# the message, not the data: `sql()` returns (rows, error) and a probe that
# rolls itself back always ends as an error
_, probe = sql("""
do $$
declare
  p uuid; other uuid; eff uuid;
begin
  select id into p from public.products where category_id is not null limit 1;
  select id into other from public.product_categories
   where parent_id is null and id <> (select category_id from public.products where id = p)
   limit 1;

  update public.products set admin_category_id = other where id = p;
  select effective_category_id into eff from public.products where id = p;
  if eff <> other then
    raise exception 'CHECK0031 the hand decision did not win';
  end if;

  -- and the counts the menu prints follow it, which is the half that used to
  -- be missed
  if not exists (
    select 1 from public.v_category_counts v
     join public.product_categories c on c.slug = v.category_slug
    where c.id = other and v.subcategory_slug is null
  ) then
    raise exception 'CHECK0031 the moved product is not counted in its new category';
  end if;

  update public.products set admin_category_id = null where id = p;
  select effective_category_id into eff from public.products where id = p;
  if eff <> (select category_id from public.products where id = p) then
    raise exception 'CHECK0031 clearing it did not restore the import';
  end if;

  raise exception 'CHECK0031 OK';
end $$;
""", allow_error=True)
check("a hand move wins, is counted, and can be undone",
      "CHECK0031 OK" in str(probe), True)

# ------------------------------------------------------------ https on images
_, bad = sql("""
do $$
declare p uuid;
begin
  select id into p from public.products limit 1;
  update public.products set admin_image_url = 'http://insecure/x.jpg' where id = p;
  raise exception 'CHECK0031 http was accepted';
end $$;
""", allow_error=True)
check("an http photo address is refused", "products_admin_image_is_https" in str(bad), True)

print()
if all(results):
    print(f"  {len(results)} checks passed")
else:
    print(f"  {results.count(False)} of {len(results)} FAILED")
    sys.exit(1)
