# -*- coding: utf-8 -*-
"""
Applies 0018 and proves every rule it claims, then leaves nothing behind.

The sync is the one function in this project that writes thousands of rows at
once, and §19 is a list of things it must NOT touch. A list like that cannot
be verified by reading the code — the only convincing evidence is a stock row
with a manual adjustment and a live reservation on it, synced, and still
intact afterwards. So each scenario below builds real rows, runs the real
function, reads the result back, and reports it.

Every scenario ends by raising its own findings as an exception. That carries
the numbers out AND rolls the fixture away, so a production database is left
exactly as it was found (the last step checks that).

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0018_apply_and_verify.py --apply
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
MIGRATION = os.path.join(HERE, "..", "migrations", "0018_stock_sync.sql")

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
    """Runs one DO block, extracts its CHECK0018 line, compares with expected.

    Note on expectations: plpgsql's `%` renders a boolean as `t` / `f`, not
    `true` / `false`. Three of these said `true` on the first run and failed
    against correct behaviour — the kind of test bug that, reversed, would
    have hidden a real one.
    """
    _, message = sql("do $$\n" + body + "\nend $$;", allow_error=True)
    if not message or "CHECK0018" not in message:
        print(f"  FAIL  {name}\n        no result came back: {str(message)[:500]}")
        return False
    line = message[message.index("CHECK0018"):].split("\\n")[0].split('"')[0]
    line = line.replace("CHECK0018", "").strip()
    ok = line.startswith(expected)
    print(f"  {'PASS' if ok else 'FAIL'}  {name}")
    print(f"        {line}")
    if not ok:
        print(f"        expected: {expected}")
    return ok


# the fixture every scenario starts from: one warehouse, one real product,
# one stock row carrying a manual adjustment, one live reservation
FIXTURE = """
declare
  v_wh    uuid;
  v_pid   uuid;
  v_code  text;
  v_inv   uuid;
  v_res   uuid;
  v_order uuid;
  v_item  uuid;
  v_qty   integer;
  v_adj   integer;
  v_sync  timestamptz;
  v_state text;
  v_base  integer;
  v_log   record;
  v_result jsonb;
  v_cand  record;
begin
  insert into public.warehouses (apex_warehouse_code, name, is_sellable_online)
  values ('CHK18', 'check 0018', true) returning id into v_wh;

  select id, apex_product_code into v_pid, v_code
    from public.products where apex_product_code is not null order by sku limit 1;
  if v_pid is null then
    select id into v_pid from public.products order by sku limit 1;
    v_code := 'CHK18PRODUCT';
    update public.products set apex_product_code = v_code where id = v_pid;
  end if;
"""

SCENARIOS = []

# ---------------------------------------------------------------------
# §18, §19 — two columns change, and the forbidden list does not
# ---------------------------------------------------------------------
SCENARIOS.append((
    "§18/§19 the sync writes apex_quantity and nothing else",
    FIXTURE + """
  insert into public.inventory (product_id, warehouse_id, apex_quantity, manual_adjustment)
  values (v_pid, v_wh, 3, 2) returning id into v_inv;

  insert into public.inventory_reservations
    (product_id, warehouse_id, quantity, status)
  values (v_pid, v_wh, 1, 'ACTIVE') returning id into v_res;

  -- a dry run must change nothing at all
  v_result := public.apply_stock_sync(
    jsonb_build_array(jsonb_build_object(
      'product_code', v_code, 'warehouse_code', 'CHK18', 'quantity', 7)),
    'check', true);
  select apex_quantity into v_qty from public.inventory where id = v_inv;
  if v_qty <> 3 then
    raise exception 'CHECK0018 FAILED dry run wrote % instead of leaving 3', v_qty;
  end if;
  if exists (select 1 from public.integration_logs
              where integration_type = 'STOCK_DAILY_SYNC' and started_at > now() - interval '1 minute') then
    raise exception 'CHECK0018 FAILED a dry run wrote an integration log';
  end if;

  -- and now for real
  v_result := public.apply_stock_sync(
    jsonb_build_array(jsonb_build_object(
      'product_code', v_code, 'warehouse_code', 'CHK18', 'quantity', 7)),
    'check', false);

  select apex_quantity, manual_adjustment, last_apex_sync_at
    into v_qty, v_adj, v_sync
    from public.inventory where id = v_inv;
  select status into v_state from public.inventory_reservations where id = v_res;

  raise exception 'CHECK0018 apex=% (want 7) manual=% (want 2) synced=% reservation=% (want ACTIVE) dry_changed=3 status=% received=% updated=% changed=%',
    v_qty, v_adj, (v_sync is not null), v_state,
    v_result->>'status', v_result->>'received', v_result->>'updated', v_result->>'changed';
""",
    "apex=7 (want 7) manual=2 (want 2) synced=t reservation=ACTIVE (want ACTIVE) "
    "dry_changed=3 status=SUCCESS received=1 updated=1 changed=1",
))

# ---------------------------------------------------------------------
# §45 — the log row, and what a partial run says
# ---------------------------------------------------------------------
SCENARIOS.append((
    "problem rows are counted, named and logged (§45)",
    FIXTURE + """
  insert into public.inventory (product_id, warehouse_id, apex_quantity, manual_adjustment)
  values (v_pid, v_wh, 3, 0) returning id into v_inv;

  v_result := public.apply_stock_sync(jsonb_build_array(
      jsonb_build_object('product_code', v_code,   'warehouse_code', 'CHK18',   'quantity', 4),
      jsonb_build_object('product_code', 'NOSUCH', 'warehouse_code', 'CHK18',   'quantity', 1),
      jsonb_build_object('product_code', v_code,   'warehouse_code', 'NOSUCHW', 'quantity', 1),
      jsonb_build_object('product_code', v_code,   'warehouse_code', 'CHK18',   'quantity', 'abc'),
      jsonb_build_object('product_code', '',       'warehouse_code', 'CHK18',   'quantity', 1),
      jsonb_build_object('product_code', v_code,   'warehouse_code', 'CHK18',   'quantity', 9)),
    'check', false);

  select apex_quantity into v_qty from public.inventory where id = v_inv;
  select status, records_received, records_failed, records_updated, error_message
    into v_log
    from public.integration_logs order by started_at desc limit 1;

  raise exception 'CHECK0018 apex=% (want 9, the last duplicate) received=% failed=% duplicates=% status=% log_status=% log_failed=% codes=[%]',
    v_qty, v_result->>'received', v_result->>'failed', v_result->>'duplicates',
    v_result->>'status', v_log.status, v_log.records_failed, v_log.error_message;
""",
    "apex=9 (want 9, the last duplicate) received=6 failed=5 duplicates=1 status=PARTIAL "
    "log_status=PARTIAL log_failed=5 codes=[BAD_QUANTITY, DUPLICATE_ROW, NO_PRODUCT_CODE, "
    "UNKNOWN_PRODUCT, UNKNOWN_WAREHOUSE]",
))

# ---------------------------------------------------------------------
# a pair APEX reports that the website has no row for
# ---------------------------------------------------------------------
SCENARIOS.append((
    "a product/warehouse pair with no stock row is inserted, not failed",
    FIXTURE + """
  v_result := public.apply_stock_sync(
    jsonb_build_array(jsonb_build_object(
      'product_code', v_code, 'warehouse_code', 'CHK18', 'quantity', 6)),
    'check', false);

  select apex_quantity, manual_adjustment into v_qty, v_adj
    from public.inventory where product_id = v_pid and warehouse_id = v_wh;

  raise exception 'CHECK0018 inserted=% apex=% (want 6) manual=% (want 0) failed=%',
    v_result->>'inserted', v_qty, v_adj, v_result->>'failed';
""",
    "inserted=1 apex=6 (want 6) manual=0 (want 0) failed=0",
))

# ---------------------------------------------------------------------
# §15.2, §15.3, §16 — the hold, its baseline, and its release
# ---------------------------------------------------------------------
SCENARIOS.append((
    "§15.2/§15.3 a hold keeps its baseline, survives the sync, then releases",
    FIXTURE + """
  insert into public.inventory (product_id, warehouse_id, apex_quantity, manual_adjustment)
  values (v_pid, v_wh, 5, 0) returning id into v_inv;

  insert into public.orders (order_number, contact_name, phone, subtotal, total)
  values ('EH-0018CHECK', 'check 0018', '+995000000000', 100, 100)
  returning id into v_order;

  insert into public.order_items
    (order_id, product_id, sku_at_purchase, product_name_at_purchase,
     quantity, unit_price_at_purchase, line_total)
  values (v_order, v_pid, 'CHK-0018', 'check 0018', 1, 100, 100)
  returning id into v_item;

  insert into public.inventory_reservations
    (order_id, order_item_id, product_id, warehouse_id, quantity, status)
  values (v_order, v_item, v_pid, v_wh, 1, 'ACTIVE') returning id into v_res;

  -- §15.2: confirming the order holds the stock and records what APEX showed
  perform public.set_order_status(v_order, 'CREATED_IN_APEX', 'check', 'erp order created');
  select status, apex_quantity_at_pending into v_state, v_base
    from public.inventory_reservations where id = v_res;

  -- not releasable yet: APEX has not moved
  select is_releasable, blocked_by into v_cand
    from public.v_reservation_release_candidates where reservation_id = v_res;

  -- APEX now reports the deduction; §16: the sync must not touch the hold
  v_result := public.apply_stock_sync(
    jsonb_build_array(jsonb_build_object(
      'product_code', v_code, 'warehouse_code', 'CHK18', 'quantity', 4)),
    'check', false);

  if (select status from public.inventory_reservations where id = v_res)
       <> 'PENDING_APEX_DEDUCTION' then
    raise exception 'CHECK0018 FAILED the sync changed the reservation status (§16)';
  end if;
  if (select apex_quantity_at_pending from public.inventory_reservations where id = v_res)
       is distinct from v_base then
    raise exception 'CHECK0018 FAILED the sync overwrote the baseline (§16)';
  end if;

  perform public.release_deducted_reservations(array[v_res], 'check');

  raise exception 'CHECK0018 pending=% baseline=% (want 5) blocked_before=%/% released=% released_at=% audit=%',
    v_state, v_base, v_cand.is_releasable, v_cand.blocked_by,
    (select status from public.inventory_reservations where id = v_res),
    (select released_at is not null from public.inventory_reservations where id = v_res),
    (select count(*) from public.audit_log
      where entity_id = v_order::text and field = 'reservation');
""",
    "pending=PENDING_APEX_DEDUCTION baseline=5 (want 5) blocked_before=f/APEX_HAS_NOT_DROPPED "
    "released=RELEASED released_at=t audit=1",
))

# ---------------------------------------------------------------------
# the release refuses what the evidence does not cover
# ---------------------------------------------------------------------
SCENARIOS.append((
    "§15.3 the release refuses a hold with no evidence",
    FIXTURE + """
  insert into public.inventory (product_id, warehouse_id, apex_quantity)
  values (v_pid, v_wh, 5) returning id into v_inv;

  insert into public.orders (order_number, contact_name, phone, subtotal, total)
  values ('EH-0018CHECK2', 'check 0018', '+995000000000', 100, 100)
  returning id into v_order;

  insert into public.inventory_reservations
    (order_id, product_id, warehouse_id, quantity, status)
  values (v_order, v_pid, v_wh, 1, 'ACTIVE') returning id into v_res;

  perform public.set_order_status(v_order, 'CREATED_IN_APEX', 'check', '');

  -- APEX still shows 5: nothing has been deducted
  begin
    perform public.release_deducted_reservations(array[v_res], 'check');
    v_state := 'RELEASED ANYWAY';
  exception when others then
    v_state := sqlerrm;
  end;

  -- an order moved back out of APEX blocks the release for the other reason
  perform public.set_order_status(v_order, 'PENDING_APEX_CHECK', 'check', '');
  select is_releasable, blocked_by into v_cand
    from public.v_reservation_release_candidates where reservation_id = v_res;

  raise exception 'CHECK0018 refused=[%] then_blocked_by=% releasable=%',
    v_state, v_cand.blocked_by, v_cand.is_releasable;
""",
    "refused=[NOT_RELEASABLE: APEX_HAS_NOT_DROPPED] then_blocked_by=ORDER_NOT_IN_APEX "
    "releasable=f",
))

# ---------------------------------------------------------------------
# an empty or malformed feed is refused outright
# ---------------------------------------------------------------------
SCENARIOS.append((
    "an empty feed and a non-array are refused",
    """
declare
  v_a text;
  v_b text;
begin
  begin
    perform public.apply_stock_sync('[]'::jsonb, 'check', true);
    v_a := 'ACCEPTED';
  exception when others then v_a := sqlerrm; end;
  begin
    perform public.apply_stock_sync('{"product_code":"1"}'::jsonb, 'check', true);
    v_b := 'ACCEPTED';
  exception when others then v_b := sqlerrm; end;
  raise exception 'CHECK0018 empty=[%] object=[%]', v_a, v_b;
""",
    "empty=[FEED_EMPTY] object=[FEED_NOT_AN_ARRAY]",
))

# ---------------------------------------------------------------------
# run them
# ---------------------------------------------------------------------
with open(MIGRATION, encoding="utf-8") as handle:
    migration = handle.read()

if not APPLY:
    print("dry run — nothing was sent. Re-run with --apply.")
    print(f"would apply {os.path.basename(MIGRATION)} ({len(migration)} bytes) to {REF}")
    print(f"and run {len(SCENARIOS)} scenarios")
    sys.exit(0)

before, _ = sql("""
select (select count(*) from public.orders)::int                 as orders,
       (select count(*) from public.warehouses)::int             as warehouses,
       (select count(*) from public.inventory)::int              as inventory,
       (select count(*) from public.inventory_reservations)::int as reservations,
       (select count(*) from public.integration_logs)::int       as logs,
       (select count(*) from public.products)::int               as products,
       (select count(apex_product_code) from public.products)::int as apex_codes
""")
print("before  ", before[0])

sql(migration)
print("applied  0018\n")

failures = 0
for name, body, expected in SCENARIOS:
    if not probe(name, body, expected):
        failures += 1

after, _ = sql("""
select (select count(*) from public.orders)::int                 as orders,
       (select count(*) from public.warehouses)::int             as warehouses,
       (select count(*) from public.inventory)::int              as inventory,
       (select count(*) from public.inventory_reservations)::int as reservations,
       (select count(*) from public.integration_logs)::int       as logs,
       (select count(*) from public.products)::int               as products,
       (select count(apex_product_code) from public.products)::int as apex_codes
""")
print("\nafter   ", after[0])
if after[0] != before[0]:
    print("FAIL — the fixtures did not roll back cleanly")
    failures += 1

print()
if failures:
    sys.exit(f"{failures} of {len(SCENARIOS)} scenarios failed")
print(f"PASS — all {len(SCENARIOS)} scenarios, database unchanged.")
