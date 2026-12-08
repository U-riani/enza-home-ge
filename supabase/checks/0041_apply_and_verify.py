# -*- coding: utf-8 -*-
"""
Previews 0041, applies it, and proves the size an order keeps is the size the
shop showed.

    python3 supabase/checks/0041_apply_and_verify.py                  # preview only
    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0041_apply_and_verify.py --apply

🔴 ORDER MATTERS. The deployed code SELECTS `size_at_purchase` on the order
screens; PostgREST answers a request for a column that does not exist with a
400, and that read is the customer's own order history. So this goes first and
the deploy follows.

Applying early is safe on its own: the column is additive, the trigger only
fills it, and nothing live reads it yet.

🔴 WHAT IS NOT DONE HERE. This does not place an order. `place_order` reserves
stock and takes an order number, and a test order on a live shop is rubbish
somebody has to clear up. What IS checked is the part that could be wrong —
the expression that chooses between the corrected size and the imported one —
tried against real rows of the real catalogue.
"""
import json, os, re, sys, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0041_order_size_at_purchase.sql")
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


print("\n0041 — which size was bought\n")
print("the migration itself")
text = open(MIGRATION, encoding="utf-8").read()
statements = "\n".join(
    line for line in text.splitlines() if not line.lstrip().startswith("--"))

check("adds exactly one column",
      statements.count("add column if not exists"), 1)
check("…and it is size_at_purchase",
      "add column if not exists size_at_purchase text" in statements, True)
check("fills it as the line is created", "before insert on public.order_items" in statements, True)
check("the corrected size wins over the imported one",
      statements.index("p.admin_overrides->'size'->>'value'")
      < statements.index("nullif(btrim(p.size)"), True)
check("an explicit value is never overwritten",
      "if new.size_at_purchase is null" in statements, True)
check("drops no table and no column",
      re.search(r"\bdrop\s+(table|column)\b", statements, re.I) is not None, False)
check("touches no existing row",
      re.search(r"^\s*update\s+public\.", statements, re.I | re.M) is not None, False)
check("the export view gains it at the END, where a replace allows it",
      statements.rstrip().rfind("oi.size_at_purchase") > statements.rfind("oi.created_at"), True)

print("\nthe catalogue as it stands")
rows, _ = sql("""
    select count(*)::text as products,
           count(*) filter (where nullif(btrim(size), '') is not null)::text as with_size,
           count(*) filter (where variant_group is not null)::text as grouped,
           count(distinct variant_group)::text as groups
      from public.products
""")
r = rows[0] if rows else {}
note(f"products: {r.get('products')} · with a size: {r.get('with_size')} · "
     f"in a size family: {r.get('grouped')} across {r.get('groups')} families")

have, _ = sql("""
    select count(*)::text as n from information_schema.columns
     where table_schema='public' and table_name='order_items' and column_name='size_at_purchase'
""")
note("the column already exists — this run would be a re-apply"
     if (have or [{}])[0].get("n") != "0" else "the column does not exist yet")

if not all(results):
    sys.exit("\npreview failed — not applying\n")
if not APPLY:
    print("\npreview only. Re-run with --apply to apply.\n")
    sys.exit(0)

print("\napplying…")
lines_before, _ = sql("select count(*)::text as n from public.order_items")
_, err = sql(text, allow_error=True)
if err:
    sys.exit(f"apply failed: {err[:900]}")
print("  applied")

print("\nafterwards")
col, _ = sql("""
    select data_type, is_nullable from information_schema.columns
     where table_schema='public' and table_name='order_items' and column_name='size_at_purchase'
""")
check("the column exists and is optional",
      [(c["data_type"], c["is_nullable"]) for c in (col or [])], [("text", "YES")])

trig, _ = sql("""
    select tgname, tgenabled from pg_trigger
     where tgrelid = 'public.order_items'::regclass and tgname = 'order_items_fill_size'
""")
check("the trigger is there and enabled",
      [(t["tgname"], t["tgenabled"]) for t in (trig or [])],
      [("order_items_fill_size", "O")])

lines_after, _ = sql("select count(*)::text as n from public.order_items")
check("no order line was added or lost",
      (lines_after or [{}])[0]["n"], (lines_before or [{}])[0]["n"])

view, _ = sql("""
    select count(*)::text as n from information_schema.columns
     where table_schema='public' and table_name='v_order_items_priced'
       and column_name='size_at_purchase'
""")
check("the export view carries it", (view or [{}])[0].get("n"), "1")

# ---- the expression itself, tried on real rows ------------------------------
print("\nthe size it would record, read from real products")
probe, _ = sql("""
    select p.sku, p.size,
           p.admin_overrides->'size'->>'value' as corrected,
           coalesce(nullif(btrim(p.admin_overrides->'size'->>'value'), ''),
                    nullif(btrim(p.size), '')) as would_record
      from public.products p
     where p.variant_group is not null
       and nullif(btrim(p.size), '') is not null
     order by p.sku
     limit 5
""")
for row in probe or []:
    note(f"{row['sku']}: size={row['size']!r} corrected={row['corrected']!r} "
         f"→ records {row['would_record']!r}")
check("every one of them records the size the shop shows",
      [row["would_record"] == (row["corrected"] or row["size"]) for row in (probe or [])],
      [True] * len(probe or []))

overridden, _ = sql("""
    select p.sku, p.size, p.admin_overrides->'size'->>'value' as corrected,
           coalesce(nullif(btrim(p.admin_overrides->'size'->>'value'), ''),
                    nullif(btrim(p.size), '')) as would_record
      from public.products p
     where nullif(btrim(p.admin_overrides->'size'->>'value'), '') is not null
     limit 3
""")
if overridden:
    check("a hand-corrected size wins over the imported one",
          [row["would_record"] == row["corrected"] for row in overridden],
          [True] * len(overridden))
else:
    note("no product has a hand-corrected size yet — nothing to try that half on")

print()
sys.exit(0 if all(results) else "some checks failed")
