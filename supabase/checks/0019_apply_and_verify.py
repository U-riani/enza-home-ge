# -*- coding: utf-8 -*-
"""
Applies 0019 and proves the checkout stock check, leaving nothing behind.

The rule that needs the most evidence is not "refuse an oversold line" — it is
the opposite one: a product the website has NO stock figure for must stay
orderable. Get that wrong and the shop stops selling 4,355 products the day
the first warehouse appears. So the scenarios below check both directions,
plus the two cases that are easy to get subtly wrong: the same SKU on two
basket lines (one shelf, not two) and a line that needs more than one
warehouse to fill.

Each scenario raises its own findings, which carries the numbers out and rolls
the fixture away. `place_order` is called for real — orders, items and
reservations are created and then undone.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0019_apply_and_verify.py --apply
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
MIGRATION = os.path.join(HERE, "..", "migrations", "0019_checkout_stock_check.sql")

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
    if not message or "CHECK0019" not in message:
        print(f"  FAIL  {name}\n        no result came back: {str(message)[:500]}")
        return False
    line = message[message.index("CHECK0019"):].split("\\n")[0].split('"')[0]
    line = line.replace("CHECK0019", "").strip()
    ok = line.startswith(expected)
    print(f"  {'PASS' if ok else 'FAIL'}  {name}")
    print(f"        {line}")
    if not ok:
        print(f"        expected: {expected}")
    return ok


# one priced, visible product and a basket helper
FIXTURE = """
declare
  v_wh   uuid;
  v_wh2  uuid;
  v_pid  uuid;
  v_sku  text;
  v_inv  uuid;
  v_res  uuid;
  v_result jsonb;
  v_order uuid;
  v_err  text;
  v_rows text;
  v_avail jsonb;
  v_contact jsonb := jsonb_build_object(
    'name', 'check 0019', 'phone', '+995000000000', 'address', 'test');
begin
  select p.id, p.sku into v_pid, v_sku
    from public.products p
    join public.v_active_prices v on v.sku = p.sku
   where p.is_visible and p.is_active
   order by p.sku limit 1;
  if v_pid is null then
    raise exception 'CHECK0019 FAILED no priced, visible product to test with';
  end if;

  insert into public.warehouses (apex_warehouse_code, name, is_sellable_online)
  values ('CHK19', 'check 0019', true) returning id into v_wh;
"""

SCENARIOS = []

SCENARIOS.append((
    "a product with no stock figure stays orderable (the rule that matters most)",
    FIXTURE + """
  v_result := public.place_order(
    jsonb_build_array(jsonb_build_object('sku', v_sku, 'quantity', 2)),
    v_contact, null, null);
  v_order := (v_result->>'order_id')::uuid;

  raise exception 'CHECK0019 order=% items=% reservations=% (want 0 — unknown stock is not a hold)',
    (v_result->>'order_number' is not null),
    (select count(*) from public.order_items where order_id = v_order),
    (select count(*) from public.inventory_reservations where order_id = v_order);
""",
    "order=t items=1 reservations=0 (want 0 — unknown stock is not a hold)",
))

SCENARIOS.append((
    "§20 known stock refuses more than there is, and accepts what there is",
    FIXTURE + """
  insert into public.inventory (product_id, warehouse_id, apex_quantity)
  values (v_pid, v_wh, 2) returning id into v_inv;

  begin
    v_result := public.place_order(
      jsonb_build_array(jsonb_build_object('sku', v_sku, 'quantity', 3)),
      v_contact, null, null);
    v_err := 'ACCEPTED 3 OF 2';
  exception when others then v_err := sqlerrm; end;

  v_result := public.place_order(
    jsonb_build_array(jsonb_build_object('sku', v_sku, 'quantity', 2)),
    v_contact, null, null);
  v_order := (v_result->>'order_id')::uuid;

  raise exception 'CHECK0019 refused=[%] then reserved=% available_after=%',
    regexp_replace(v_err, 'INSUFFICIENT_STOCK: \\S+', 'INSUFFICIENT_STOCK: SKU', 'g'),
    (select coalesce(sum(quantity), 0) from public.inventory_reservations
      where order_id = v_order and status = 'ACTIVE'),
    (select coalesce(sum(available_quantity), 0) from public.v_product_availability
      where product_id = v_pid);
""",
    "refused=[INSUFFICIENT_STOCK: SKU want 3 available 2] then reserved=2 available_after=0",
))

SCENARIOS.append((
    "§20 the same SKU on two lines draws on one shelf",
    FIXTURE + """
  insert into public.inventory (product_id, warehouse_id, apex_quantity)
  values (v_pid, v_wh, 2);

  begin
    v_result := public.place_order(
      jsonb_build_array(
        jsonb_build_object('sku', v_sku, 'quantity', 1, 'colour', 'A'),
        jsonb_build_object('sku', v_sku, 'quantity', 2, 'colour', 'B')),
      v_contact, null, null);
    v_err := 'ACCEPTED 3 OF 2';
  exception when others then v_err := sqlerrm; end;

  raise exception 'CHECK0019 two_lines=[%]',
    regexp_replace(v_err, 'INSUFFICIENT_STOCK: \\S+', 'INSUFFICIENT_STOCK: SKU', 'g');
""",
    "two_lines=[INSUFFICIENT_STOCK: SKU want 3 available 2]",
))

SCENARIOS.append((
    "§13 one line is split across warehouses, and the next line sees what it took",
    FIXTURE + """
  insert into public.warehouses (apex_warehouse_code, name, is_sellable_online)
  values ('CHK19B', 'check 0019 second', true) returning id into v_wh2;

  insert into public.inventory (product_id, warehouse_id, apex_quantity)
  values (v_pid, v_wh, 1), (v_pid, v_wh2, 2);

  v_result := public.place_order(
    jsonb_build_array(
      jsonb_build_object('sku', v_sku, 'quantity', 2, 'colour', 'A'),
      jsonb_build_object('sku', v_sku, 'quantity', 1, 'colour', 'B')),
    v_contact, null, null);
  v_order := (v_result->>'order_id')::uuid;

  select string_agg(w.apex_warehouse_code || ':' || r.quantity, ' ' order by w.apex_warehouse_code)
    into v_rows
    from public.inventory_reservations r
    join public.warehouses w on w.id = r.warehouse_id
   where r.order_id = v_order;

  raise exception 'CHECK0019 allocation=[%] total=% available_after=%',
    v_rows,
    (select sum(quantity) from public.inventory_reservations where order_id = v_order),
    (select coalesce(sum(available_quantity), 0) from public.v_product_availability
      where product_id = v_pid);
""",
    "allocation=[CHK19:1 CHK19B:2] total=3 available_after=0",
))

SCENARIOS.append((
    "§12 the figure respects a manual adjustment and an existing hold",
    FIXTURE + """
  insert into public.inventory (product_id, warehouse_id, apex_quantity, manual_adjustment)
  values (v_pid, v_wh, 5, -1) returning id into v_inv;

  insert into public.inventory_reservations
    (product_id, warehouse_id, quantity, status)
  values (v_pid, v_wh, 1, 'ACTIVE');

  begin
    v_result := public.place_order(
      jsonb_build_array(jsonb_build_object('sku', v_sku, 'quantity', 4)),
      v_contact, null, null);
    v_err := 'ACCEPTED 4 OF 3';
  exception when others then v_err := sqlerrm; end;

  v_result := public.place_order(
    jsonb_build_array(jsonb_build_object('sku', v_sku, 'quantity', 3)),
    v_contact, null, null);

  raise exception 'CHECK0019 available=% refused=[%] three_accepted=%',
    (select available_quantity from public.v_product_availability where product_id = v_pid),
    regexp_replace(v_err, 'INSUFFICIENT_STOCK: \\S+', 'INSUFFICIENT_STOCK: SKU', 'g'),
    (v_result->>'order_number' is not null);
""",
    "available=0 refused=[INSUFFICIENT_STOCK: SKU want 4 available 3] three_accepted=t",
))

SCENARIOS.append((
    "a warehouse that is not sellable online, or not active, contributes nothing",
    FIXTURE + """
  update public.warehouses set is_sellable_online = false where id = v_wh;
  insert into public.inventory (product_id, warehouse_id, apex_quantity)
  values (v_pid, v_wh, 5) returning id into v_inv;

  insert into public.warehouses (apex_warehouse_code, name, is_sellable_online, is_active)
  values ('CHK19C', 'check 0019 inactive', true, false) returning id into v_wh2;
  insert into public.inventory (product_id, warehouse_id, apex_quantity)
  values (v_pid, v_wh2, 7);

  -- neither counts, so the product reads as having no figure at all
  v_avail := public.check_cart_availability(
    jsonb_build_array(jsonb_build_object('sku', v_sku, 'quantity', 9)));

  raise exception 'CHECK0019 rows=% has_data=% ok=%',
    (select count(*) from public.v_product_availability where product_id = v_pid),
    v_avail->0->>'has_stock_data', v_avail->0->>'ok';
""",
    "rows=0 has_data=false ok=true",
))

SCENARIOS.append((
    "§20 check_cart_availability sums a repeated SKU and names the figure",
    FIXTURE + """
  insert into public.inventory (product_id, warehouse_id, apex_quantity)
  values (v_pid, v_wh, 2);

  v_avail := public.check_cart_availability(jsonb_build_array(
    jsonb_build_object('sku', v_sku, 'quantity', 1),
    jsonb_build_object('sku', v_sku, 'quantity', 2),
    jsonb_build_object('sku', 'NO-SUCH-SKU', 'quantity', 1)));

  raise exception 'CHECK0019 lines=% requested=% available=% ok=% unknown_ok=% unknown_data=%',
    jsonb_array_length(v_avail),
    v_avail->0->>'requested', v_avail->0->>'available', v_avail->0->>'ok',
    v_avail->1->>'ok', v_avail->1->>'has_stock_data';
""",
    "lines=2 requested=3 available=2 ok=false unknown_ok=true unknown_data=false",
))

SCENARIOS.append((
    "a visitor may ask the question but still cannot read the stock tables",
    FIXTURE + """
  insert into public.inventory (product_id, warehouse_id, apex_quantity)
  values (v_pid, v_wh, 5);

  -- `has_table_privilege` answers about the GRANT, and anon holds one on
  -- every table in `public` by Supabase's default. RLS is what actually
  -- stops the read, so the only meaningful test is to become anon and try.
  set local role anon;
  begin
    v_rows := (select count(*) from public.inventory)::text;
  exception when others then v_rows := sqlerrm; end;
  begin
    v_err := (select count(*) from public.inventory_reservations)::text;
  exception when others then v_err := sqlerrm; end;
  begin
    v_avail := public.check_cart_availability(
      jsonb_build_array(jsonb_build_object('sku', v_sku, 'quantity', 1)));
  exception when others then v_avail := to_jsonb(sqlerrm); end;

  raise exception 'CHECK0019 as_anon inventory=[%] reservations=[%] function_answer=% execute=%',
    v_rows, v_err, v_avail->0->>'available',
    has_function_privilege('anon', 'public.check_cart_availability(jsonb)', 'execute');
""",
    "as_anon inventory=[0] reservations=[0] function_answer=5 execute=t",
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
select (select count(*) from public.orders)::int                 as orders,
       (select count(*) from public.order_items)::int            as items,
       (select count(*) from public.inventory_reservations)::int as reservations,
       (select count(*) from public.warehouses)::int             as warehouses,
       (select count(*) from public.inventory)::int              as inventory,
       (select count(*) from public.products)::int               as products
"""

before, _ = sql(COUNTS)
print("before  ", before[0])

sql(migration)
print("applied  0019\n")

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
    # `place_order` is the live checkout, so a failure needs a way back, not
    # a diagnosis session with the site unable to take orders
    print("ROLLBACK: re-apply supabase/checks/0019_rollback_place_order.sql")
    print("          (0013's definition, verbatim — the site then takes orders")
    print("           again without the §20 check)")
    sys.exit(f"{failures} of {len(SCENARIOS)} scenarios failed")
print(f"PASS — all {len(SCENARIOS)} scenarios, database unchanged.")
