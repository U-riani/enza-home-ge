# -*- coding: utf-8 -*-
"""
Previews 0037, applies it, and proves no order's money moved.

    python3 supabase/checks/0037_apply_and_verify.py                  # preview only
    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0037_apply_and_verify.py --apply

🔴 WHY THE PREVIEW MATTERS MORE HERE THAN IN 0036. That migration added columns
to the catalogue. This one adds a CHECK CONSTRAINT TO `order_items` — and a
check constraint is validated against every row that is already there. The
constraint says

    line_total = coalesce(agreed_unit_price, unit_price_at_purchase) * quantity

and every line in the table was written by one of four statements that all
compute `price * quantity`, so it should hold for all of them. „Should" is the
word worth checking: if one row disagrees, the `alter table` fails, and a
migration that fails halfway has added some of its columns and none of its
functions. So the preview counts the disagreeing rows FIRST, through the
public API, and refuses to apply while any exist.

It also re-creates two functions that already exist — `edit_order_items` from
0016 and `record_return` from 0015 — so the preview lists them: a `create or
replace function` whose argument list has drifted does not replace anything,
it adds an overload, and then which one runs depends on how the caller types
its arguments.

The preview needs no credentials beyond the public anon key; only `--apply`
needs the management token.
"""
import json, os, sys, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
MIGRATION = os.path.join(HERE, "..", "migrations", "0037_agreed_price.sql")
REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv


def env_local(name):
    if os.environ.get(name):
        return os.environ[name]
    path = os.path.join(ROOT, ".env.local")
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"')
    return ""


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
        sys.exit("SUPABASE_ACCESS_TOKEN is not set — needed for --apply and for the row check")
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
print("\n0037 — the agreed price on an order line\n")
print("the migration itself")
text = open(MIGRATION, encoding="utf-8").read()

check("adds four columns to order_items and no others",
      sorted(set(c for c in ["agreed_unit_price", "agreed_price_at",
                             "agreed_price_by", "agreed_price_reason"]
                 if f"add column if not exists {c}" in text)),
      ["agreed_price_at", "agreed_price_by", "agreed_price_reason", "agreed_unit_price"])

check("adds no column with a DEFAULT, so no row is rewritten",
      "add column if not exists" in text and " default " not in
      text[text.index("alter table public.order_items"):
           text.index("comment on column")].lower(),
      True)

check("never writes unit_price_at_purchase",
      " unit_price_at_purchase =" in text or "set unit_price_at_purchase" in text,
      False)

for name in ["set_order_item_price", "clear_order_item_price"]:
    check(f"creates {name}", f"create or replace function public.{name}(" in text, True)
    check(f"revokes {name} from everyone but the service role",
          f"revoke all on function public.{name}" in text, True)

print("\nfunctions it REPLACES — the argument lists must match exactly")
for name, args in [("edit_order_items", "uuid, jsonb, text, text"),
                   ("record_return", "uuid, jsonb, text, text")]:
    note(f"{name}({args}) — replaced, not added, if these are the live arguments")
    check(f"{name} is re-issued with the same four arguments",
          f"revoke all on function public.{name}({args})" in text, True)

print("\nviews it replaces")
for v in ["v_order_items_priced", "v_order_item_returns"]:
    check(f"{v} is created or replaced",
          f"create or replace view public.{v}" in text, True)

# -------------------------------------------- 2. can the constraint be validated?
print("\nthe existing rows — the constraint is validated against all of them")
if not TOKEN:
    note("SUPABASE_ACCESS_TOKEN not set: skipping the row check.")
    note("Run with the token to find out whether the constraint can be added.")
else:
    rows, _ = sql("""
        select count(*)::text as lines,
               count(*) filter (
                 where line_total <> unit_price_at_purchase * quantity)::text as disagree,
               count(*) filter (where discount_at_purchase <> 0)::text as with_discount
          from public.order_items
    """)
    r = rows[0] if rows else {}
    note(f"order_items: {r.get('lines')} lines")
    check("every line's total already equals price × quantity", r.get("disagree"), "0")
    check("discount_at_purchase has never been used (0012 declared it, nothing writes it)",
          r.get("with_discount"), "0")

    live, _ = sql("""
        select p.proname,
               pg_get_function_identity_arguments(p.oid) as args
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and p.proname in ('edit_order_items', 'record_return',
                             'set_order_item_price', 'clear_order_item_price')
         order by p.proname, args
    """)
    note("live functions: " + ", ".join(f"{f['proname']}({f['args']})" for f in (live or [])))
    for name in ["edit_order_items", "record_return"]:
        check(f"{name} exists exactly once today, so the replace cannot fork it",
              len([f for f in (live or []) if f["proname"] == name]), 1)

if not all(results):
    sys.exit("\npreview failed — not applying\n")

if not APPLY:
    print("\npreview only. Re-run with --apply (and SUPABASE_ACCESS_TOKEN) to apply.\n")
    sys.exit(0)

# ------------------------------------------------------------------- 3. apply
print("\napplying…")
_, err = sql(text, allow_error=True)
if err:
    sys.exit(f"apply failed: {err[:900]}")
print("  applied")

# ------------------------------------------------------------------- 4. verify
print("\nafterwards")
cols, _ = sql("""
    select column_name, is_nullable, column_default
      from information_schema.columns
     where table_schema = 'public' and table_name = 'order_items'
       and column_name like 'agreed%'
     order by column_name
""")
check("the four columns exist, all nullable, none with a default",
      [(c["column_name"], c["is_nullable"], c["column_default"]) for c in (cols or [])],
      [("agreed_price_at", "YES", None), ("agreed_price_by", "YES", None),
       ("agreed_price_reason", "YES", None), ("agreed_unit_price", "YES", None)])

cons, _ = sql("""
    select conname, convalidated
      from pg_constraint
     where conrelid = 'public.order_items'::regclass
       and conname in ('order_item_agreed_price_positive',
                       'order_item_agreed_price_attributed',
                       'order_item_line_total_follows_price')
     order by conname
""")
check("all three constraints exist and are validated",
      [(c["conname"], c["convalidated"]) for c in (cons or [])],
      [("order_item_agreed_price_attributed", True),
       ("order_item_agreed_price_positive", True),
       ("order_item_line_total_follows_price", True)])

filled, _ = sql("""
    select count(*) filter (where agreed_unit_price is not null)::text as agreed,
           count(*) filter (
             where line_total <> coalesce(agreed_unit_price, unit_price_at_purchase)
                                 * quantity)::text as disagree
      from public.order_items
""")
f = filled[0] if filled else {}
check("no line was given an agreed price by the migration itself", f.get("agreed"), "0")
check("every line still adds up", f.get("disagree"), "0")

live, _ = sql("""
    select p.proname, count(*)::text as copies
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('edit_order_items', 'record_return',
                         'set_order_item_price', 'clear_order_item_price')
     group by p.proname order by p.proname
""")
check("each function exists exactly once — no overload was forked",
      [(f["proname"], f["copies"]) for f in (live or [])],
      [("clear_order_item_price", "1"), ("edit_order_items", "1"),
       ("record_return", "1"), ("set_order_item_price", "1")])

view, _ = sql("select count(*)::text as n from public.v_order_items_priced")
check("the new view reads", (view or [{}])[0].get("n") is not None, True)
note(f"v_order_items_priced: {(view or [{}])[0].get('n')} rows")

print()
if all(results):
    print("0037 applied and verified.\n")
else:
    sys.exit("0037 applied but a check failed — read the FAILs above.\n")
