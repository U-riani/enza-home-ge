# -*- coding: utf-8 -*-
"""
Previews 0036, applies it, and proves it changed nothing that already existed.

    python3 supabase/checks/0036_apply_and_verify.py                  # preview only
    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0036_apply_and_verify.py --apply

WHY A PREVIEW IS WORTH WRITING FOR AN „ADD COLUMN" MIGRATION. Because the
claim „this is additive, nothing can break" is exactly the kind of claim that
is believed instead of checked. Three things can go wrong in a migration that
only adds columns, and each one is silent:

  1. a column added with a DEFAULT rewrites every row — on `products` that is
     3,204 rows and a new `updated_at` on each of them, which would make the
     catalogue look edited today;
  2. a CHECK constraint added over existing data fails the whole migration
     halfway through, leaving some columns added and some not;
  3. a view that the storefront reads is REPLACED to carry the new columns —
     and a `create or replace view` that drops or reorders a column takes the
     campaign strip off every page of the shop.

So the preview reads the schema and the SQL first, and takes a FINGERPRINT of
every Georgian column — a count and an md5 of its values in a fixed order.
`--apply` takes the same fingerprint afterwards and compares them. „Nothing
changed" then means the bytes are identical, not that nobody noticed.

The preview needs no credentials beyond the public anon key the website
itself uses; only `--apply` needs the management token.
"""
import hashlib, json, os, re, sys, urllib.error, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
MIGRATION = os.path.join(HERE, "..", "migrations", "0036_english_columns.sql")
PRINT_FILE = os.path.join(HERE, "0036-fingerprint.json")
REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv

# ---------------------------------------------------------------- the public key
def env_local(name):
    if os.environ.get(name):
        return os.environ[name]
    path = os.path.join(ROOT, ".env.local")
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"')
    return ""

REST = env_local("NEXT_PUBLIC_SUPABASE_URL").rstrip("/")
ANON = env_local("NEXT_PUBLIC_SUPABASE_ANON_KEY")
if not REST or not ANON:
    sys.exit("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY not found")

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

# ------------------------------------------------------------------ the two doors
def rest(path, allow_error=False):
    """Reads as the website does: the public key, through PostgREST."""
    req = urllib.request.Request(
        f"{REST}/rest/v1/{path}",
        headers={"apikey": ANON, "Authorization": f"Bearer {ANON}"})
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            return json.loads(res.read().decode("utf-8") or "null"), None
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", "replace")
        if allow_error:
            return None, body
        sys.exit(f"read failed ({err.code}) on {path}: {body[:300]}")

def rest_all(table, columns, order):
    """Every row, in a fixed order — PostgREST stops at 1,000 without asking."""
    out, offset = [], 0
    while True:
        rows, _ = rest(f"{table}?select={columns}&order={order}&limit=1000&offset={offset}")
        out += rows
        if len(rows) < 1000:
            return out
        offset += 1000

def sql(query, allow_error=False):
    if not TOKEN:
        sys.exit("SUPABASE_ACCESS_TOKEN is not set — needed for --apply")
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

# ------------------------------------------------------------------ what 0036 adds
NEW = {
    "products": ["name_en", "subtitle_en", "description_en", "features_en",
                 "colour_en", "badge_en"],
    "product_categories": ["label_en"],
    "product_attributes": ["key_en", "value_en"],
    "product_colors": ["name_en"],
    "promotions": ["title_en", "body_en"],
}
# the Georgian columns whose bytes must not move, and how to read them
FINGERPRINT = [
    ("products", "sku,name_ka,subtitle_ka,description_ka,features_ka,colour_ka,badge_ka", "sku,id"),
    ("product_categories", "slug,label_ka,parent_id,sort_order", "slug,id"),
    ("product_attributes", "product_id,group_name,key_ka,value_ka", "product_id,group_name,key_ka"),
    ("product_colors", "product_id,name_ka,hex", "product_id,name_ka"),
    ("v_active_promotions", "code,title_ka,body_ka", "code"),
]

def fingerprint():
    out = {}
    for table, columns, order in FINGERPRINT:
        rows = rest_all(table, columns, order)
        blob = json.dumps(rows, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        out[table] = {"rows": len(rows), "md5": hashlib.md5(blob.encode("utf-8")).hexdigest()}
    return out

def column_state():
    """Which of the new columns the database has — asked as the website asks."""
    state = {}
    for table, columns in NEW.items():
        for column in columns:
            rows, err = rest(f"{table}?select={column}&limit=1", allow_error=True)
            state[f"{table}.{column}"] = err is None
    return state

# =====================================================================
print(f"\n0036 — English beside Georgian  ({'APPLY' if APPLY else 'PREVIEW'})\n")

# ---------------------------------------------------------------------
print("the migration file, read as text")
sql_text = open(MIGRATION, encoding="utf-8").read()

def split_statements(text):
    """
    Statements, split on the semicolons that END one.

    A naive `text.split(";")` was wrong here and wrong in a way that matters:
    this migration's own column comments contain semicolons („NULL = not
    translated; the storefront shows name_ka"), so the audit below was reading
    fragments of sentences as if they were SQL — and a statement sliced in two
    cannot be audited for what it does. Single-quoted strings (with '' as the
    escape) and `--` comments are skipped over.
    """
    out, current, i, n = [], [], 0, len(text)
    while i < n:
        ch = text[i]
        if ch == "'":
            current.append(ch)
            i += 1
            while i < n:
                current.append(text[i])
                if text[i] == "'":
                    if i + 1 < n and text[i + 1] == "'":
                        current.append(text[i + 1])
                        i += 2
                        continue
                    i += 1
                    break
                i += 1
            continue
        if ch == "-" and text[i:i + 2] == "--":
            end = text.find("\n", i)
            i = n if end == -1 else end
            continue
        if ch == ";":
            statement = "".join(current).strip()
            if statement:
                out.append(statement)
            current = []
            i += 1
            continue
        current.append(ch)
        i += 1
    tail = "".join(current).strip()
    if tail:
        out.append(tail)
    return out

statements = split_statements(sql_text)
check("every statement is additive — no drop/delete/update/truncate of data",
      [s[:60] for s in statements
       if re.search(r"\b(drop\s+table|drop\s+column|delete\s+from|truncate|update\s+\w+\s+set)\b",
                    s, re.I)], [])
check("no new column carries a DEFAULT, so no row is rewritten",
      [s[:60] for s in statements
       if re.search(r"add\s+column.*\bdefault\b", s, re.I | re.S)], [])
check("no new column is NOT NULL, so NULL can mean „not translated yet\"",
      [s[:60] for s in statements
       if re.search(r"add\s+column.*\bnot\s+null\b", s, re.I | re.S)], [])
check("every column the migration adds is one this check knows about",
      sorted(set(re.findall(r"add column if not exists\s+(\w+)", sql_text))),
      sorted({c for cols in NEW.values() for c in cols}))
dropped = re.findall(r"drop constraint if exists\s+(\w+)", sql_text)
check("the only constraints dropped are the ones this migration re-adds",
      sorted(set(dropped)),
      sorted(set(re.findall(r"add constraint\s+(\w+)", sql_text))))
view = re.search(r"create or replace view public\.v_active_promotions.*?;", sql_text, re.S)
check("the replaced view still carries every column it carried before",
      all(c in (view.group(0) if view else "")
          for c in ["code", "title_ka", "body_ka", "discount_percent",
                    "discount_amount", "placements"]), True)
check("…and still runs as the caller, so RLS still applies",
      "security_invoker = true" in (view.group(0) if view else ""), True)

# ---------------------------------------------------------------------
print("\nthe database as it is now")
state = column_state()
present = [k for k, v in state.items() if v]
if APPLY:
    note(f"{len(present)} of {len(state)} English columns already present")
else:
    check("none of the English columns exists yet", present, [])

# ---------------------------------------------------------------------
print("\nthe work this unlocks (and how much of it there is)")
GEORGIAN = re.compile(r"[Ⴀ-ჿ]")
products = rest_all("products",
                    "sku,name_ka,subtitle_ka,description_ka,features_ka,colour_ka,badge_ka",
                    "sku,id")
visible = rest_all("products", "sku", "sku,id")   # RLS already hides the rest
def georgian_values(field):
    seen = set()
    for row in products:
        value = row.get(field)
        if isinstance(value, list):
            for item in value:
                if item and GEORGIAN.search(str(item)):
                    seen.add(str(item))
        elif value and GEORGIAN.search(str(value)):
            seen.add(str(value))
    return seen
for field in ["name_ka", "subtitle_ka", "description_ka", "features_ka", "colour_ka", "badge_ka"]:
    values = georgian_values(field)
    note(f"products.{field:<16} {len(values):>5} distinct Georgian "
         f"{sum(len(v) for v in values):>7} characters")
categories = rest_all("product_categories", "slug,label_ka,is_active", "slug,id")
note(f"product_categories.label_ka  {len({c['label_ka'] for c in categories}):>5} distinct")
attributes = rest_all("product_attributes", "key_ka,value_ka", "product_id,group_name,key_ka")
keys = {a["key_ka"] for a in attributes if GEORGIAN.search(a["key_ka"] or "")}
vals = {a["value_ka"] for a in attributes if GEORGIAN.search(a["value_ka"] or "")}
note(f"product_attributes           {len(keys):>5} distinct Georgian keys, "
     f"{len(vals)} distinct Georgian values ({len(attributes)} rows)")
note(f"visible products in the shop {len(visible):>5}")

# ---------------------------------------------------------------------
print("\nfingerprint of every Georgian column")
before = fingerprint()
for table, data in before.items():
    note(f"{table:<22} {data['rows']:>6} rows   md5 {data['md5']}")

if not APPLY:
    json.dump(before, open(PRINT_FILE, "w", encoding="utf-8"), indent=2, sort_keys=True)
    note(f"written to {os.path.relpath(PRINT_FILE, ROOT)}")
    print("\nwhat --apply would run")
    for statement in statements:
        head = re.sub(r"\s+", " ", statement)[:96]
        print(f"  {head};")
    print(f"\n{sum(results)}/{len(results)} preview checks passed — nothing was written\n")
    sys.exit(0 if all(results) else 1)

# =====================================================================
# --apply
# =====================================================================
if not os.path.exists(PRINT_FILE):
    sys.exit("run the preview first: it records the fingerprint this compares against")
recorded = json.load(open(PRINT_FILE, encoding="utf-8"))

print("\napplying")
sql(sql_text)
note("0036 executed")

print("\nthe columns exist, with the type and the nullability the contract needs")
# base tables only. `information_schema.columns` lists a VIEW's columns too,
# and `v_active_promotions` now has `title_en` and `body_en` of its own — which
# is the point of replacing it, and which made the first run of this check fail
# on its own success. The view is checked where it belongs, at the bottom.
rows, _ = sql("""
  select c.table_name, c.column_name, c.data_type, c.is_nullable, c.column_default
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name
   where c.table_schema = 'public'
     and t.table_type = 'BASE TABLE'
     and c.column_name like '%\\_en'
   order by c.table_name, c.column_name;
""")
got = {f"{r['table_name']}.{r['column_name']}": (r["is_nullable"], r["column_default"])
       for r in (rows or [])}
check("all twelve are there", sorted(got), sorted({f"{t}.{c}" for t, cs in NEW.items() for c in cs}))
check("every one of them is nullable with no default",
      sorted({v for v in got.values()}), [("YES", None)])
check("features_en is an array, like features_ka",
      [r["data_type"] for r in (rows or [])
       if r["table_name"] == "products" and r["column_name"] == "features_en"], ["ARRAY"])

print("\na blank English value is refused, so it can never shadow the Georgian")
_, err = sql("""
  begin;
  update public.products set name_en = '   '
   where sku = (select sku from public.products order by sku limit 1);
  rollback;
""", allow_error=True)
check("an all-whitespace name_en is rejected by the database",
      bool(err and "products_english_not_blank" in err), True)
_, err = sql("""
  begin;
  update public.products set name_en = 'Mattress 070x120'
   where sku = (select sku from public.products order by sku limit 1);
  rollback;
""", allow_error=True)
check("…while a real English name is accepted", err, None)

# 🔴 THE PROBES ABOVE WROTE, AND THE ROLLBACK IS AN ASSUMPTION UNTIL IT IS
# CHECKED. The second one sets a real English name on a real product and
# relies on `rollback` to undo it; if the management API ran those three lines
# as separate statements, the rollback would be a no-op and one product would
# be left carrying a name nobody chose. The fingerprint below cannot see it —
# it covers the Georgian columns. So the English ones are counted: after a
# migration that only ADDS columns, every one of them must be empty on every
# row.
print("\nthe probes left nothing behind")
rows, _ = sql("""
  select 'products.name_en'        as what, count(name_en)        as filled from public.products
  union all select 'products.subtitle_en',    count(subtitle_en)    from public.products
  union all select 'products.description_en', count(description_en) from public.products
  union all select 'products.features_en',    count(features_en)    from public.products
  union all select 'products.colour_en',      count(colour_en)      from public.products
  union all select 'products.badge_en',       count(badge_en)       from public.products
  union all select 'product_categories.label_en', count(label_en)   from public.product_categories
  union all select 'product_attributes.key_en',   count(key_en)     from public.product_attributes
  union all select 'product_attributes.value_en', count(value_en)   from public.product_attributes
  union all select 'product_colors.name_en',      count(name_en)    from public.product_colors
  union all select 'promotions.title_en',         count(title_en)   from public.promotions
  union all select 'promotions.body_en',          count(body_en)    from public.promotions
  order by what;
""")
check("every English column is empty on every row — no probe survived",
      sorted({(r["what"], int(r["filled"])) for r in (rows or [])}, key=lambda x: x[0]),
      sorted([(w, 0) for w in [
          "product_attributes.key_en", "product_attributes.value_en",
          "product_categories.label_en", "product_colors.name_en",
          "products.badge_en", "products.colour_en", "products.description_en",
          "products.features_en", "products.name_en", "products.subtitle_en",
          "promotions.body_en", "promotions.title_en"]], key=lambda x: x[0]))

print("\nnothing that already existed moved")
after = fingerprint()
for table in recorded:
    check(f"{table} is byte-identical ({recorded[table]['rows']} rows)",
          after.get(table), recorded[table])

print("\nthe website can read the new columns through the public key")
state = column_state()
check("every English column is readable by anon, as the storefront reads it",
      sorted(k for k, v in state.items() if not v), [])
rows, _ = rest("v_active_promotions?select=code,title_ka,title_en,body_en&limit=5")
check("the campaign view carries both languages", isinstance(rows, list), True)
note(f"live campaigns: {[r['code'] for r in (rows or [])]}")

print(f"\n{sum(results)}/{len(results)} checks passed\n")
sys.exit(0 if all(results) else 1)
