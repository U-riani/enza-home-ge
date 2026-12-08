# -*- coding: utf-8 -*-
"""
Previews 0038, applies it, and proves no photograph was lost.

    python3 supabase/checks/0038_apply_and_verify.py                  # preview only
    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0038_apply_and_verify.py --apply

🔴 ORDER MATTERS, AND IN ONE DIRECTION ONLY. The new storefront code SELECTS
`admin_image_urls`; PostgREST answers a request for a column that does not
exist with a 400, and that request is the catalogue read behind every page.
So this migration goes FIRST and the deploy follows it. The other way round is
a blank shop.

Applying it early is safe: the column is additive, and the trigger only mirrors
`admin_image_urls[1]` into `admin_image_url` — which the old code reads and no
importer writes. With the old code live, every row still has exactly one
hand-set photograph and the trigger copies it back onto itself.

🔴 WHAT THE PREVIEW IS ACTUALLY FOR. The backfill carries each existing
`admin_image_url` into the new array, and it runs BEFORE the trigger exists.
If a stored address does not satisfy the trigger's own rules, the row would
pass the backfill and then fail the first time anything updated that product —
an error nobody would connect to this migration. So the preview counts the
addresses that would not survive, and refuses while any exist.

The preview needs the management token (it reads `products`, which is not
public in this shape).
"""
import json, os, re, sys, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0038_admin_image_gallery.sql")
REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv

results = []


def check(name, got, want):
    ok = got == want
    results.append(ok)
    print(f"  {'ok  ' if ok else 'FAIL'}  {name}")
    if not ok:
        print(f"          got  {got!r}\n          want {want!r}")
    return ok


def note(text):
    print(f"        {text}")


def sql(query, allow_error=False):
    if not TOKEN:
        sys.exit("SUPABASE_ACCESS_TOKEN is not set — needed for the row check and for --apply")
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{REF}/database/query",
        data=json.dumps({"query": query}).encode("utf-8"),
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        method="POST")
    try:
        with urllib.request.urlopen(req, timeout=600) as res:
            return json.loads(res.read().decode("utf-8") or "null"), None
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", "replace")
        if allow_error:
            return None, body
        sys.exit(f"query failed ({err.code}): {body[:600]}")


# ------------------------------------------------------------------ 1. the SQL
print("\n0038 — more than one hand-set photograph\n")
print("the migration itself")
text = open(MIGRATION, encoding="utf-8").read()
# the prose explains what this does NOT touch, so the statements are read apart
# from it — otherwise the explanation itself would fail the check it describes
statements = "\n".join(
    line for line in text.splitlines() if not line.lstrip().startswith("--"))

check("adds exactly one column",
      text.count("add column if not exists"), 1)
check("…and it is admin_image_urls",
      "add column if not exists admin_image_urls text[] not null default '{}'" in text, True)
check("never drops a column",
      "drop column" in statements.lower(), False)
# `product_images` is NAMED in a column comment, which is documentation that
# happens to live in a statement — so the check looks for a verb aimed at it
check("never touches product_images, which is what the brand published",
      re.search(r"(alter|drop|truncate|update|delete\s+from|insert\s+into)\s+"
                r"(table\s+)?(public\.)?product_images\b", statements, re.I) is not None,
      False)
check("carries the existing single photograph into the list",
      "set admin_image_urls = array[admin_image_url]" in text, True)
check("…before the trigger exists, so a stored value cannot be rejected mid-backfill",
      text.index("set admin_image_urls = array[admin_image_url]")
      < text.index("create trigger products_sync_admin_images"), True)
check("the trigger is dropped first, so re-running cannot fork it",
      "drop trigger if exists products_sync_admin_images on public.products;" in text, True)
for rule in ["TOO_MANY_IMAGES", "BAD_IMAGE_URL", "IMAGE_URL_TOO_LONG", "DUPLICATE_IMAGE_URL"]:
    check(f"the trigger refuses {rule}", f"'{rule}" in text, True)
check("the scalar is set from the array and nowhere else",
      text.count("new.admin_image_url :="), 1)

# --------------------------------------------------- 2. what is already stored
print("\nthe rows that exist today")
rows, _ = sql("""
    select count(*)::text                                              as products,
           count(*) filter (where admin_image_url is not null)::text    as hand_set,
           count(*) filter (
             where admin_image_url is not null
               and admin_image_url !~ '^https://\\S')::text             as not_https,
           count(*) filter (
             where admin_image_url is not null
               and length(admin_image_url) > 600)::text                 as too_long
      from public.products
""")
r = rows[0] if rows else {}
note(f"products: {r.get('products')}, with a hand-set photograph: {r.get('hand_set')}")
check("every stored address would survive the trigger's https rule", r.get("not_https"), "0")
check("…and its length rule", r.get("too_long"), "0")

exists, _ = sql("""
    select count(*)::text as n
      from information_schema.columns
     where table_schema = 'public' and table_name = 'products'
       and column_name = 'admin_image_urls'
""")
already = (exists[0]["n"] if exists else "0") != "0"
note("the column already exists — this run would be a no-op re-apply"
     if already else "the column does not exist yet")

if not all(results):
    sys.exit("\npreview failed — not applying\n")

if not APPLY:
    print("\npreview only. Re-run with --apply to apply.\n")
    sys.exit(0)

# ------------------------------------------------------------------- 3. apply
print("\napplying…")
before, _ = sql("select count(*)::text as n from public.products where admin_image_url is not null")
_, err = sql(text, allow_error=True)
if err:
    sys.exit(f"apply failed: {err[:900]}")
print("  applied")

# ------------------------------------------------------------------- 4. verify
print("\nafterwards")
cols, _ = sql("""
    select data_type, is_nullable, column_default
      from information_schema.columns
     where table_schema = 'public' and table_name = 'products'
       and column_name = 'admin_image_urls'
""")
check("the column exists, not null, defaulting to an empty list",
      [(c["data_type"], c["is_nullable"], c["column_default"]) for c in (cols or [])],
      [("ARRAY", "NO", "'{}'::text[]")])

trig, _ = sql("""
    select tgname, tgenabled
      from pg_trigger
     where tgrelid = 'public.products'::regclass
       and tgname = 'products_sync_admin_images'
""")
check("the trigger is there and enabled",
      [(t["tgname"], t["tgenabled"]) for t in (trig or [])],
      [("products_sync_admin_images", "O")])

kept, _ = sql("""
    select count(*) filter (where admin_image_url is not null)::text        as hand_set,
           count(*) filter (where admin_image_urls <> '{}')::text           as with_list,
           count(*) filter (
             where admin_image_url is distinct from admin_image_urls[1])::text as adrift
      from public.products
""")
k = kept[0] if kept else {}
check("no photograph was lost", k.get("hand_set"), (before[0]["n"] if before else None))
check("…and every one of them is now element one of a list",
      k.get("with_list"), k.get("hand_set"))
check("the scalar and the array agree on every row", k.get("adrift"), "0")

# the rules, tried rather than read
print("\nthe trigger, tried on a real row")
probe, _ = sql("""
    select id from public.products
     where admin_image_url is null and admin_image_urls = '{}'
     order by created_at limit 1
""")
if not probe:
    note("no untouched product to try it on — skipping")
else:
    pid = probe[0]["id"]
    for label, value, should_fail in [
        ("http:// is refused",        "array['http://x/y.jpg']",                       True),
        ("the same picture twice",    "array['https://x/a.jpg','https://x/a.jpg']",    True),
        ("thirteen is too many",      "(select array_agg('https://x/'||g||'.jpg') from generate_series(1,13) g)", True),
        ("three good ones are kept",  "array['https://x/a.jpg','https://x/b.jpg','https://x/c.jpg']", False),
    ]:
        _, e = sql(f"update public.products set admin_image_urls = {value} where id = '{pid}'",
                   allow_error=True)
        check(label, e is not None, should_fail)
    scalar, _ = sql(f"select admin_image_url, admin_image_urls from public.products where id = '{pid}'")
    check("…with the first one mirrored into the scalar",
          scalar[0]["admin_image_url"] if scalar else None, "https://x/a.jpg")
    sql(f"update public.products set admin_image_urls = '{{}}' where id = '{pid}'")
    after, _ = sql(f"select admin_image_url, admin_image_urls from public.products where id = '{pid}'")
    check("the probe product is back as it was",
          [(after[0]["admin_image_url"], after[0]["admin_image_urls"])] if after else None,
          [(None, [])])

print()
sys.exit(0 if all(results) else "some checks failed")
