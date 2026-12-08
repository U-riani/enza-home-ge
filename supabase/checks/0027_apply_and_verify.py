# -*- coding: utf-8 -*-
"""
Applies 0027 and proves the override layer is safe before anything uses it.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0027_apply_and_verify.py --apply

The point of these scenarios is not that the column exists — it is that the
IMPORTERS cannot touch it. Each one writes real rows and rolls itself back.
"""
import json
import os
import sys
import urllib.error
import urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0027_admin_overrides.sql")

if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(query, allow_error=False):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{REF}/database/query",
        data=json.dumps({"query": query}).encode("utf-8"),
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as res:
            return json.loads(res.read().decode("utf-8") or "null"), None
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", "replace")
        if allow_error:
            return None, body
        sys.exit(f"query failed ({err.code}): {body[:600]}")


results = []


def probe(name, body, expected):
    _, message = sql("do $$\n" + body + "\nend $$;", allow_error=True)
    if not message or "CHECK0027" not in message:
        print(f"  FAIL  {name}\n        no result came back: {str(message)[:300]}")
        results.append(False)
        return
    line = message[message.index("CHECK0027"):].split("\\n")[0].split('"')[0]
    line = line.replace("CHECK0027", "", 1).strip()
    ok = line.startswith(expected)
    print(f"  {'PASS' if ok else 'FAIL'}  {name}\n        {line}")
    if not ok:
        print(f"        expected: {expected}")
    results.append(ok)


with open(MIGRATION, encoding="utf-8") as handle:
    migration = handle.read()

if not APPLY:
    print("dry run — nothing was sent. Re-run with --apply.")
    print(f"would apply {os.path.basename(MIGRATION)} ({len(migration)} bytes) to {REF}")
    sys.exit(0)

COUNTS = """
select (select count(*) from public.products)::int                 as products,
       (select count(*) from public.product_extra_categories)::int as extra_categories,
       (select count(*) from public.products
         where admin_overrides <> '{}'::jsonb)::int                as with_overrides
"""

sql(migration)
before, _ = sql(COUNTS)
print(f"applied  0027 · {before[0]}\n")

# ---------------------------------------------------------------------
FIXTURE = """
declare
  v_id   uuid;
  v_sku  text;
  v_cat  uuid;
  v_over jsonb;
begin
  -- a VISIBLE, ACTIVE product: the public read policy is scoped to the
  -- product itself, and 1,151 of the 4,355 are hidden
  select id, sku into v_id, v_sku
    from public.products where is_visible and is_active order by sku limit 1;
  select id into v_cat from public.product_categories order by slug limit 1;
"""

probe(
    "every product starts with no corrections at all",
    FIXTURE + """
  raise exception 'CHECK0027 empty=% total=%',
    (select count(*) from public.products where admin_overrides <> '{}'::jsonb),
    (select count(*) from public.products);
""",
    "empty=0",
)

probe(
    "a correction can be stored and read back",
    FIXTURE + """
  update public.products
     set admin_overrides = jsonb_build_object('colour_ka',
           jsonb_build_object('value', 'CHECK0027 ლურჯი', 'base', colour_ka,
                              'at', now()::text, 'by', 'check'))
   where id = v_id;
  select admin_overrides into v_over from public.products where id = v_id;
  raise exception 'CHECK0027 stored=% remembers_base=%',
    (v_over->'colour_ka'->>'value'),
    (v_over->'colour_ka' ? 'base');
""",
    "stored=CHECK0027 ლურჯი remembers_base=t",
)

# THE WHOLE POINT: the importer must not be able to touch it
probe(
    "the Excel Product Master import cannot wipe a correction",
    FIXTURE + """
  update public.products
     set admin_overrides = jsonb_build_object('colour_ka',
           jsonb_build_object('value', 'CHECK0027 ლურჯი', 'base', 'ცისფერი',
                              'at', now()::text, 'by', 'check'))
   where id = v_id;

  -- exactly what `apply_product_master` does to a matched row
  update public.products p
     set colour_ka = 'CHECK0027 იმპორტის ფერი',
         name_ka   = 'CHECK0027 იმპორტის სახელი',
         updated_at = now()
   where p.id = v_id;

  select admin_overrides into v_over from public.products where id = v_id;
  raise exception 'CHECK0027 override=% base_moved_to=%',
    (v_over->'colour_ka'->>'value'),
    (select colour_ka from public.products where id = v_id);
""",
    "override=CHECK0027 ლურჯი base_moved_to=CHECK0027 იმპორტის ფერი",
)

probe(
    "rubbish cannot be stored in place of an object",
    FIXTURE + """
  declare v_err text := 'none';
  begin
    begin
      update public.products set admin_overrides = '"not an object"'::jsonb where id = v_id;
    exception when others then v_err := 'refused';
    end;
    raise exception 'CHECK0027 %', v_err;
  end;
""",
    "refused",
)

probe(
    "a product can belong to a second category",
    FIXTURE + """
  insert into public.product_extra_categories (product_id, category_id, created_by)
  values (v_id, v_cat, 'check');
  raise exception 'CHECK0027 rows=% unique_pair=%',
    (select count(*) from public.product_extra_categories where product_id = v_id),
    (select count(*) from public.product_extra_categories
      where product_id = v_id and category_id = v_cat);
""",
    "rows=1 unique_pair=1",
)

probe(
    "…but not twice to the same one",
    FIXTURE + """
  declare v_err text := 'none';
  begin
    insert into public.product_extra_categories (product_id, category_id) values (v_id, v_cat);
    begin
      insert into public.product_extra_categories (product_id, category_id) values (v_id, v_cat);
    exception when unique_violation then v_err := 'refused';
    end;
    raise exception 'CHECK0027 %', v_err;
  end;
""",
    "refused",
)

probe(
    "a category with products in it cannot be deleted from under them",
    FIXTURE + """
  declare v_err text := 'none';
  begin
    insert into public.product_extra_categories (product_id, category_id) values (v_id, v_cat);
    begin
      delete from public.product_categories where id = v_cat;
    exception when others then v_err := 'refused';
    end;
    raise exception 'CHECK0027 %', v_err;
  end;
""",
    "refused",
)

probe(
    "the storefront's own key may read the extra categories",
    FIXTURE + """
  declare v_seen int;
  begin
    insert into public.product_extra_categories (product_id, category_id) values (v_id, v_cat);
    set local role anon;
    select count(*) into v_seen from public.product_extra_categories where product_id = v_id;
    reset role;
    raise exception 'CHECK0027 anon_sees=%', v_seen;
  end;
""",
    "anon_sees=1",
)

probe(
    "size is a column now, and empty, so nothing renders differently",
    FIXTURE + """
  raise exception 'CHECK0027 filled=%',
    (select count(*) from public.products where size is not null);
""",
    "filled=0",
)

after, _ = sql(COUNTS)
print(f"\nafter   {after[0]}")
failures = results.count(False)
if after[0] != before[0]:
    print("FAIL — the fixtures did not roll back cleanly")
    failures += 1

print()
if failures:
    sys.exit(f"{failures} checks failed")
print(f"PASS — all {len(results)} scenarios, catalogue unchanged.")
