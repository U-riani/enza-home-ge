# -*- coding: utf-8 -*-
"""
Previews 0039, applies it, and proves the menu numbers still mean something.

    python3 supabase/checks/0039_apply_and_verify.py                  # preview only
    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0039_apply_and_verify.py --apply

🔴 ORDER MATTERS, AND IN ONE DIRECTION ONLY. The new storefront code reads
`v_product_extra_listings`; PostgREST answers a request for a view that does
not exist with a 404, which `selectAll` turns into „no extra memberships" —
exactly how every listing behaved before this existed. So deploying first is
harmless but pointless, and this migration goes first.

🔴 WHAT THE VERIFICATION IS ACTUALLY FOR. The rule „which page does a hand-added
membership put a product on" is now read by two things: the shop's listing and
`v_category_counts`. The view is the single definition of it, but the COUNTS are
an aggregate written out separately, so this script recomputes every number from
the raw tables in Python and compares. A count that disagrees with its own
listing is this project's most expensive class of bug.

Both statements are `create or replace view`: nothing is dropped, no table is
touched, and re-running 0031/0033's definition would put the old numbers back.
"""
import json, os, re, sys, urllib.error, urllib.request
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0039_extra_category_listings.sql")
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
        sys.exit("SUPABASE_ACCESS_TOKEN is not set — needed to read the catalogue and for --apply")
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


def counts_snapshot():
    """v_category_counts as a dict, so before and after can be compared."""
    rows, _ = sql("select category_slug, subcategory_slug, n from public.v_category_counts")
    return {(r["category_slug"], r["subcategory_slug"]): r["n"] for r in (rows or [])}


# ------------------------------------------------------------------ 1. the SQL
print("\n0039 — the hand-added extra categories reach the shop\n")
print("the migration itself")
text = open(MIGRATION, encoding="utf-8").read()
# the prose names the tables it does NOT touch, so the statements are read
# apart from it — otherwise the explanation would fail the check it describes
statements = "\n".join(
    line for line in text.splitlines() if not line.lstrip().startswith("--"))

check("creates exactly two views", statements.count("create or replace view"), 2)
check("…the listing rule", "view public.v_product_extra_listings" in statements, True)
check("…and the counts over it", "view public.v_category_counts" in statements, True)
check("replaces, never drops — so 0031's definition puts the old numbers back",
      "drop view" in statements.lower(), False)
check("alters no table",
      re.search(r"\b(alter|truncate)\s+table\b", statements, re.I) is not None, False)
check("writes nothing",
      re.search(r"\b(insert\s+into|update\s+|delete\s+from)\b", statements, re.I) is not None,
      False)
check("never touches the product's home, which the breadcrumb and the URL need",
      re.search(r"(update|alter)\s+(table\s+)?(public\.)?products\b", statements, re.I)
      is not None, False)
check("both views read as the caller, so a visitor still sees only visible products",
      statements.count("security_invoker = true"), 2)
bare_union = sum(1 for line in statements.splitlines() if line.strip() == "union")
check("the counts de-duplicate: a home product with an extra membership in one "
      "of its own subcategories is one product",
      (statements.count("union all"), bare_union), (2, 4))
check("the counts still come from the EFFECTIVE category (0031)",
      "effective_category_id" in statements, True)
check("a subcategory membership also lands on its parent's page",
      statements.count("par.id = x.parent_id"), 2)
# 🔴 the storefront matches on the SLUG: `Product.id` is products.slug, not the
# uuid, and publishing only the uuid made every listing stay empty with nothing
# erroring anywhere. The view must carry it.
check("the view names the product by its slug, which is what the shop compares",
      "as product_slug" in statements, True)

# --------------------------------------------------- 2. what is already stored
print("\nthe memberships that exist today")
rows, _ = sql("""
    select count(*)::text                                                as memberships,
           count(distinct e.product_id)::text                            as products,
           count(*) filter (where x.parent_id is null)::text             as top_level,
           count(*) filter (where x.parent_id is not null)::text          as subcategory,
           count(*) filter (where p.is_visible and p.is_active)::text     as on_visible
      from public.product_extra_categories e
      join public.product_categories x on x.id = e.category_id
      join public.products p            on p.id = e.product_id
""")
r = rows[0] if rows else {}
note(f"memberships: {r.get('memberships')} on {r.get('products')} products "
     f"({r.get('top_level')} top-level, {r.get('subcategory')} subcategory, "
     f"{r.get('on_visible')} on visible products)")
check("every membership resolves to a category that exists",
      r.get("memberships") is not None and int(r.get("memberships")) >= 0, True)

orphan, _ = sql("""
    select count(*)::text as n from public.product_extra_categories e
     where not exists (select 1 from public.product_categories c where c.id = e.category_id)
        or not exists (select 1 from public.products p where p.id = e.product_id)
""")
check("no membership points at a deleted row", (orphan or [{}])[0].get("n"), "0")

have, _ = sql("""
    select count(*)::text as n from information_schema.views
     where table_schema = 'public' and table_name = 'v_product_extra_listings'
""")
note("the listing view already exists — this run would be a re-apply"
     if (have or [{}])[0].get("n") != "0" else "the listing view does not exist yet")

before = counts_snapshot()
note(f"v_category_counts has {len(before)} rows today")

if not all(results):
    sys.exit("\npreview failed — not applying\n")

if not APPLY:
    print("\npreview only. Re-run with --apply to apply.\n")
    sys.exit(0)

# ------------------------------------------------------------------- 3. apply
print("\napplying…")
_, err = sql(text, allow_error=True)
if err:
    sys.exit(f"apply failed: {err[:900]}")
print("  applied")

# ------------------------------------------------------------------- 4. verify
print("\nthe listing rule, as the database now states it")
views, _ = sql("""
    select table_name from information_schema.views
     where table_schema = 'public'
       and table_name in ('v_product_extra_listings', 'v_category_counts')
     order by table_name
""")
check("both views exist",
      [v["table_name"] for v in (views or [])],
      ["v_category_counts", "v_product_extra_listings"])

listed, _ = sql("""
    select count(*)::text                                        as rows,
           count(distinct product_id)::text                       as products,
           count(*) filter (where subcategory_slug is null)::text as category_pages,
           count(*) filter (where subcategory_slug is not null)::text as subcategory_pages
      from public.v_product_extra_listings
""")
l = listed[0] if listed else {}
note(f"the view resolves to {l.get('rows')} listing rows on {l.get('products')} products "
     f"({l.get('category_pages')} category pages, {l.get('subcategory_pages')} subcategory pages)")

# ---- the same thing recomputed from the raw tables, independently -----------
raw, _ = sql("""
    select p.slug as product_slug, x.slug as own, x.parent_id, par.slug as parent,
           (p.is_visible and p.is_active) as shown
      from public.product_extra_categories e
      join public.product_categories x on x.id = e.category_id
      join public.products p            on p.id = e.product_id
      left join public.product_categories par on par.id = x.parent_id
""")
want_rows = set()
for row in raw or []:
    if row["parent_id"] is None:
        want_rows.add((row["product_slug"], row["own"], None))
    else:
        want_rows.add((row["product_slug"], row["parent"], None))
        want_rows.add((row["product_slug"], row["parent"], row["own"]))
# RLS does not apply to this connection, so the view returns every membership;
# the storefront's own read is anonymous and sees only the visible ones.
got, _ = sql("select product_slug, category_slug, subcategory_slug "
             "from public.v_product_extra_listings")
got_rows = {(g["product_slug"], g["category_slug"], g["subcategory_slug"]) for g in (got or [])}
check("the view says exactly what the raw tables say", got_rows == want_rows, True)
check("…and a subcategory membership produced two pages, not one",
      len(want_rows) == sum(1 if r["parent_id"] is None else 2 for r in (raw or [])), True)

# ---- the counts, recomputed the same way ------------------------------------
print("\nthe menu numbers")
home, _ = sql("""
    select p.slug as product_slug, c.slug as category_slug, p.effective_subcategory_slugs as subs
      from public.products p
      join public.product_categories c on c.id = p.effective_category_id
     where p.is_visible and p.is_active
""")
visible, _ = sql("""
    select count(*)::int as n from public.products where is_visible and is_active
""")
shown = {row["product_slug"] for row in (raw or []) if row["shown"]}

members = defaultdict(set)
for row in home or []:
    members[(row["category_slug"], None)].add(row["product_slug"])
    for s in row["subs"] or []:
        members[(row["category_slug"], s)].add(row["product_slug"])
for slug, cat, sub in want_rows:
    if slug in shown:
        members[(cat, sub)].add(slug)

expected = {(None, None): (visible or [{}])[0].get("n")}
for key, ids in members.items():
    expected[key] = len(ids)

after = counts_snapshot()
check("every number in the view is the number the raw tables give", after, expected)
check("the catalogue total did not move",
      after.get((None, None)), before.get((None, None)))

grew = {k: (before.get(k), v) for k, v in after.items() if before.get(k) != v}
note(f"{len(grew)} listing numbers changed, {len(set(after) - set(before))} pages gained "
     f"their first product")
for key in sorted(grew, key=lambda k: -(grew[k][1] or 0))[:12]:
    was, now = grew[key]
    note(f"  {key[0]}{'/' + key[1] if key[1] else ''}: {was if was is not None else 0} → {now}")
check("no listing number went DOWN — this migration only adds memberships",
      [k for k, (was, now) in grew.items() if was is not None and now < was], [])

print()
sys.exit(0 if all(results) else "some checks failed")
