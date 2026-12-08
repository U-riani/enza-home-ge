# -*- coding: utf-8 -*-
"""
Applies 0023 and proves what it does — and, more importantly, what it refuses
to do.

A function that can empty shelves deserves its dangerous half tested first:
a partial feed must leave everything alone, and even a feed that claims the
whole picture must not reach a warehouse it never mentioned. Each scenario
raises its own findings, which carries the numbers out and rolls the fixture
away.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0023_apply_and_verify.py --apply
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
MIGRATION = os.path.join(HERE, "..", "migrations", "0023_full_feed_zeroing.sql")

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
        sys.exit(f"query failed ({err.code}): {body[:800]}")


def probe(name, body, expected):
    _, message = sql("do $$\n" + body + "\nend $$;", allow_error=True)
    if not message or "CHECK0023" not in message:
        print(f"  FAIL  {name}\n        no result came back: {str(message)[:400]}")
        return False
    line = message[message.index("CHECK0023"):].split("\\n")[0].split('"')[0]
    line = line.replace("CHECK0023", "").strip()
    ok = line.startswith(expected)
    print(f"  {'PASS' if ok else 'FAIL'}  {name}")
    print(f"        {line}")
    if not ok:
        print(f"        expected: {expected}")
    return ok


# two warehouses, one product with stock in both
# two warehouses and TWO linked products: coverage of a warehouse has to be
# proven by a VALID row, so one product is the one that stays mentioned and the
# other is the one the feed stops mentioning
FIXTURE = """
declare
  v_wh_a uuid;
  v_wh_b uuid;
  v_p1   uuid;
  v_p2   uuid;
  v_c1   text;
  v_c2   text;
  v_res  jsonb;
begin
  select id, apex_product_code into v_p1, v_c1
    from public.products where apex_product_code is not null order by sku limit 1;
  select id, apex_product_code into v_p2, v_c2
    from public.products where apex_product_code is not null and id <> v_p1
    order by sku limit 1;
  if v_p1 is null or v_p2 is null then
    raise exception 'CHECK0023 FAILED need two linked products to test with';
  end if;

  insert into public.warehouses (apex_warehouse_code, name, is_sellable_online)
  values ('CHK23A', 'check 0023 A', true) returning id into v_wh_a;
  insert into public.warehouses (apex_warehouse_code, name, is_sellable_online)
  values ('CHK23B', 'check 0023 B', true) returning id into v_wh_b;

  insert into public.inventory (product_id, warehouse_id, apex_quantity, manual_adjustment)
  values (v_p1, v_wh_a, 7, 2), (v_p1, v_wh_b, 5, 0), (v_p2, v_wh_b, 4, 0);
"""

SCENARIOS = []

SCENARIOS.append((
    "a PARTIAL feed leaves everything it does not mention alone",
    FIXTURE + """
  -- the feed covers warehouse A only, and does not mention this product there
  v_res := public.apply_stock_sync(jsonb_build_array(jsonb_build_object(
      'product_code', v_c1, 'warehouse_code', 'CHK23A', 'quantity', 7)),
    'check', false, false);

  raise exception 'CHECK0023 a=% b=% zeroed=% full=%',
    (select apex_quantity from public.inventory where product_id = v_p1 and warehouse_id = v_wh_a),
    (select apex_quantity from public.inventory where product_id = v_p1 and warehouse_id = v_wh_b),
    v_res->>'zeroed', v_res->>'full_feed';
""",
    "a=7 b=5 zeroed=0 full=false",
))

SCENARIOS.append((
    "a FULL feed empties what it does not mention — in its own warehouse only",
    FIXTURE + """
  -- a complete feed that covers warehouse A and reports nothing for this
  -- product there. Warehouse B is not in the feed at all and must be untouched.
  v_res := public.apply_stock_sync(jsonb_build_array(jsonb_build_object(
      'product_code', v_c1, 'warehouse_code', 'CHK23A', 'quantity', 0)),
    'check', false, true);

  raise exception 'CHECK0023 a=% b=% manual_a=% zeroed=%',
    (select apex_quantity from public.inventory where product_id = v_p1 and warehouse_id = v_wh_a),
    (select apex_quantity from public.inventory where product_id = v_p1 and warehouse_id = v_wh_b),
    (select manual_adjustment from public.inventory where product_id = v_p1 and warehouse_id = v_wh_a),
    v_res->>'zeroed';
""",
    "a=0 b=5 manual_a=2 zeroed=0",
))

SCENARIOS.append((
    "a row the full feed never mentions is zeroed, and §19's columns survive",
    FIXTURE + """
  -- a hold on the row that is about to be zeroed: §16 says a sync may not
  -- touch a reservation, whatever it does to the quantity beside it
  insert into public.inventory_reservations
    (product_id, warehouse_id, quantity, status)
  values (v_p2, v_wh_b, 1, 'ACTIVE');

  -- a COMPLETE feed: both warehouses covered by valid rows, and product 2 is
  -- no longer reported in B at all
  v_res := public.apply_stock_sync(jsonb_build_array(
      jsonb_build_object('product_code', v_c1, 'warehouse_code', 'CHK23A', 'quantity', 9),
      jsonb_build_object('product_code', v_c1, 'warehouse_code', 'CHK23B', 'quantity', 5)),
    'check', false, true);

  raise exception 'CHECK0023 p1a=% p1b=% p2b=% manual=% hold=% zeroed=% failed=%',
    (select apex_quantity from public.inventory where product_id = v_p1 and warehouse_id = v_wh_a),
    (select apex_quantity from public.inventory where product_id = v_p1 and warehouse_id = v_wh_b),
    (select apex_quantity from public.inventory where product_id = v_p2 and warehouse_id = v_wh_b),
    (select manual_adjustment from public.inventory where product_id = v_p1 and warehouse_id = v_wh_a),
    (select status from public.inventory_reservations
      where product_id = v_p2 and warehouse_id = v_wh_b),
    v_res->>'zeroed', v_res->>'failed';
""",
    "p1a=9 p1b=5 p2b=0 manual=2 hold=ACTIVE zeroed=1 failed=0",
))

SCENARIOS.append((
    "a dry run with the full-feed claim reports the zeroing and writes nothing",
    FIXTURE + """
  v_res := public.apply_stock_sync(jsonb_build_array(
      jsonb_build_object('product_code', v_c1, 'warehouse_code', 'CHK23A', 'quantity', 1),
      jsonb_build_object('product_code', v_c1, 'warehouse_code', 'CHK23B', 'quantity', 1)),
    'check', true, true);

  raise exception 'CHECK0023 zeroed=% p1a=% p2b=% dry=%',
    v_res->>'zeroed',
    (select apex_quantity from public.inventory where product_id = v_p1 and warehouse_id = v_wh_a),
    (select apex_quantity from public.inventory where product_id = v_p2 and warehouse_id = v_wh_b),
    v_res->>'dry_run';
""",
    "zeroed=1 p1a=7 p2b=4 dry=true",
))

SCENARIOS.append((
    "the three-argument call still works, and defaults to partial",
    FIXTURE + """
  v_res := public.apply_stock_sync(jsonb_build_array(jsonb_build_object(
      'product_code', v_c1, 'warehouse_code', 'CHK23A', 'quantity', 4)),
    'check', false);

  raise exception 'CHECK0023 a=% b=% full=% zeroed=%',
    (select apex_quantity from public.inventory where product_id = v_p1 and warehouse_id = v_wh_a),
    (select apex_quantity from public.inventory where product_id = v_p1 and warehouse_id = v_wh_b),
    v_res->>'full_feed', v_res->>'zeroed';
""",
    "a=4 b=5 full=false zeroed=0",
))

# ---------------------------------------------------------------------
with open(MIGRATION, encoding="utf-8") as handle:
    migration = handle.read()

if not APPLY:
    print("dry run — nothing was sent. Re-run with --apply.")
    print(f"would apply {os.path.basename(MIGRATION)} ({len(migration)} bytes) to {REF}")
    print(f"and run {len(SCENARIOS)} scenarios")
    sys.exit(0)

COUNTS = """
select (select count(*) from public.warehouses)::int as warehouses,
       (select count(*) from public.inventory)::int  as inventory,
       (select count(*) from public.inventory_reservations)::int as holds,
       (select coalesce(sum(apex_quantity), 0) from public.inventory)::int as units,
       (select count(*) from public.integration_logs)::int as journal
"""

before, _ = sql(COUNTS)
print("before  ", before[0])

sql(migration)
print("applied  0023\n")

failures = 0
for name, body, expected in SCENARIOS:
    if not probe(name, body, expected):
        failures += 1

after, _ = sql(COUNTS)
print("\nafter   ", after[0])
if after[0] != before[0]:
    print("FAIL — the fixtures did not roll back cleanly")
    failures += 1

print()
if failures:
    sys.exit(f"{failures} of {len(SCENARIOS)} scenarios failed")
print(f"PASS — all {len(SCENARIOS)} scenarios, database unchanged.")
