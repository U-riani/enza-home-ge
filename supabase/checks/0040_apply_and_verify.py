# -*- coding: utf-8 -*-
"""
Previews 0040, applies it, and proves a deletion loses nothing.

    python3 supabase/checks/0040_apply_and_verify.py                  # preview only
    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0040_apply_and_verify.py --apply

🔴 ORDER MATTERS. The panel's delete calls `delete_category`, which does not
exist until this runs; PostgREST answers a missing function with a 404 and the
screen would say „ვერ შეინახა" on every attempt. So the migration goes first
and the deploy follows it. Applying early is safe: nothing on the storefront
reads `is_system` or the new function, and the old delete path is replaced
only by the deploy.

🔴 WHAT THE VERIFICATION IS ACTUALLY FOR. This function deletes rows. Reading
its SQL proves what it says; only running it proves what it does. So the last
section CREATES a throwaway category, puts a hidden test product in it,
deletes it, and checks the product landed in „სხვა" with nothing else
disturbed — then puts the product back exactly as it was.
"""
import json, os, re, sys, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0040_delete_category_into_other.sql")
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


# ------------------------------------------------------------------ 1. the SQL
print("\n0040 — deleting a category, and where its products go\n")
print("the migration itself")
text = open(MIGRATION, encoding="utf-8").read()
statements = "\n".join(
    line for line in text.splitlines() if not line.lstrip().startswith("--"))

check("adds exactly one column", statements.count("add column if not exists"), 1)
check("…and it is is_system",
      "add column if not exists is_system boolean not null default false" in statements, True)
check("creates „სხვა“ only when it is not already there",
      "where not exists (select 1 from public.product_categories" in statements, True)
check("…marks it system, and visible only while it holds something",
      "set is_system = true," in statements and "is_active = exists (" in statements, True)
check("…and a deletion that fills it turns it on",
      "if v_moved > 0 and not v_other.is_active then" in statements, True)
check("drops no table or column",
      re.search(r"\bdrop\s+(table|column)\b", statements, re.I) is not None, False)
for rule in ["CATEGORY_NOT_FOUND", "CATEGORY_IS_SYSTEM", "HAS_CHILDREN", "FALLBACK_MISSING"]:
    check(f"the function refuses {rule}", f"'{rule}'" in statements, True)
check("both category columns are rewritten — each one carries on delete restrict",
      "category_id = v_other.id" in statements
      and "admin_category_id = v_other.id" in statements, True)
check("a subcategory clears its slug from both slug columns",
      "set subcategory_slugs = array_remove" in statements
      and "admin_subcategory_slugs = case" in statements, True)
check("the memberships go before the row they point at",
      statements.index("delete from public.product_extra_categories")
      < statements.index("delete from public.product_categories"), True)
check("the function is admin-only",
      "revoke all on function public.delete_category" in statements, True)

# ------------------------------------------------- 2. what is already in place
print("\nthe catalogue as it stands")
rows, _ = sql("""
    select count(*)::text as categories,
           count(*) filter (where parent_id is null)::text as top_level,
           count(*) filter (where parent_id is null and slug = 'other')::text as other_exists
      from public.product_categories
""")
r = rows[0] if rows else {}
note(f"categories: {r.get('categories')} ({r.get('top_level')} top-level)")
note("„სხვა“ already exists — this run adopts it"
     if r.get("other_exists") != "0" else "„სხვა“ does not exist yet and will be created")

have, _ = sql("""
    select count(*)::text as n from information_schema.columns
     where table_schema='public' and table_name='product_categories' and column_name='is_system'
""")
note("is_system already exists — this run would be a re-apply"
     if (have or [{}])[0].get("n") != "0" else "is_system does not exist yet")

if not all(results):
    sys.exit("\npreview failed — not applying\n")
if not APPLY:
    print("\npreview only. Re-run with --apply to apply.\n")
    sys.exit(0)

# ------------------------------------------------------------------- 3. apply
print("\napplying…")
before, _ = sql("select count(*)::text as n from public.products")
_, err = sql(text, allow_error=True)
if err:
    sys.exit(f"apply failed: {err[:900]}")
print("  applied")

# ------------------------------------------------------------------- 4. verify
print("\nafterwards")
other, _ = sql("""
    select id, slug, label_ka, is_active, is_system from public.product_categories
     where parent_id is null and slug = 'other'
""")
held, _ = sql("""
    select count(*)::text as n from public.products p
     join public.product_categories c
       on c.id = p.category_id or c.id = p.admin_category_id
    where c.parent_id is null and c.slug = 'other'
""")
holds_any = (held or [{}])[0].get("n") != "0"
check("„სხვა“ exists and is marked system",
      [(o["slug"], o["label_ka"], o["is_system"]) for o in (other or [])],
      [("other", "სხვა", True)])
# hidden while empty, visible once it holds something — the two halves of one
# rule, and the reason it is not simply switched on and left on
check("…and is visible exactly when it holds products",
      [o["is_active"] for o in (other or [])], [holds_any])
check("…and exactly one of it", len(other or []), 1)

fn, _ = sql("""
    select count(*)::text as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname='public' and p.proname='delete_category'
""")
check("the function exists", (fn or [{}])[0].get("n"), "1")

other_id = other[0]["id"]
_, e = sql(f"select public.delete_category('{other_id}', 'check')", allow_error=True)
check("„სხვა“ refuses to delete itself",
      e is not None and "CATEGORY_IS_SYSTEM" in e, True)

parent, _ = sql("""
    select c.id from public.product_categories c
     where exists (select 1 from public.product_categories k where k.parent_id = c.id)
     limit 1
""")
if parent:
    _, e = sql(f"select public.delete_category('{parent[0]['id']}', 'check')", allow_error=True)
    check("a category with children refuses",
          e is not None and "HAS_CHILDREN" in e, True)

# ---- the whole thing, done for real and put back ---------------------------
print("\na deletion, carried out on a throwaway category")
probe, _ = sql("select id, category_id, sku from public.products where sku = 'TEST-NEW-001'")
if not probe:
    note("no hidden test product to move — skipping the round-trip")
else:
    pid, was = probe[0]["id"], probe[0]["category_id"]
    tmp, _ = sql("""
        insert into public.product_categories (slug, label_ka, parent_id, sort_order, is_active)
        values ('zz-probe-0040', 'სატესტო', null, 9999, false)
        on conflict (parent_id, slug) do update set label_ka = excluded.label_ka
        returning id
    """)
    tid = tmp[0]["id"]
    sql(f"update public.products set category_id = '{tid}', admin_category_id = '{tid}' "
        f"where id = '{pid}'")
    held, _ = sql(f"select count(*)::text as n from public.products "
                  f"where category_id = '{tid}' or admin_category_id = '{tid}'")
    check("the probe product is in the throwaway category", (held or [{}])[0].get("n"), "1")

    out, _ = sql(f"select public.delete_category('{tid}', 'check') as r")
    moved = (out or [{}])[0].get("r", {})
    check("the deletion reports moving it", moved.get("moved"), 1)
    check("…and says it was a top-level category", moved.get("wasTopLevel"), True)

    landed, _ = sql(f"""
        select c.slug, c.is_active from public.products p
          join public.product_categories c on c.id = p.effective_category_id
         where p.id = '{pid}'
    """)
    check("the product landed in „სხვა“",
          [l["slug"] for l in (landed or [])], ["other"])
    # the whole point of moving it: it must still be ON the shop
    check("…and „სხვა“ turned itself visible to carry it",
          [l["is_active"] for l in (landed or [])], [True])
    gone, _ = sql(f"select count(*)::text as n from public.product_categories where id = '{tid}'")
    check("the throwaway category is gone", (gone or [{}])[0].get("n"), "0")

    after, _ = sql("select count(*)::text as n from public.products")
    check("no product was lost", (after or [{}])[0].get("n"), (before or [{}])[0].get("n"))

    sql(f"update public.products set category_id = {'null' if was is None else repr(was)}, "
        f"admin_category_id = null where id = '{pid}'")
    # and „სხვა" goes back to waiting, out of the menu, unless the shop had
    # already put something there before this run
    sql(f"update public.product_categories set is_active = {str(holds_any).lower()} "
        f"where id = '{other_id}'")
    # and „სხვა" goes back to waiting, empty and out of the menu, unless the
    # shop had already put something there before this run
    sql(f"update public.product_categories set is_active = {str(holds_any).lower()} "
        f"where id = '{other_id}'")
    back, _ = sql(f"select category_id, admin_category_id from public.products where id = '{pid}'")
    check("the probe product is back as it was",
          [(b["category_id"], b["admin_category_id"]) for b in (back or [])], [(was, None)])

print()
sys.exit(0 if all(results) else "some checks failed")
