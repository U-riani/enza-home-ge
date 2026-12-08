# -*- coding: utf-8 -*-
"""
Applies 0026 and proves a request now remembers its product — without losing
anything 0007 already guaranteed.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0026_apply_and_verify.py --apply

Every scenario files a real request through the real function and then deletes
it, so the table is left at exactly the count it started with.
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
MIGRATION = os.path.join(HERE, "..", "migrations", "0026_request_product_link.sql")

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
        with urllib.request.urlopen(req, timeout=120) as res:
            return json.loads(res.read().decode("utf-8") or "null"), None
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", "replace")
        if allow_error:
            return None, body
        sys.exit(f"query failed ({err.code}): {body[:600]}")


results = []


def probe(name, body, expected):
    """Runs one scenario inside a DO block that raises its findings and rolls back."""
    _, message = sql("do $$\n" + body + "\nend $$;", allow_error=True)
    if not message or "CHECK0026" not in message:
        print(f"  FAIL  {name}\n        no result came back: {str(message)[:300]}")
        results.append(False)
        return
    line = message[message.index("CHECK0026"):].split("\\n")[0].split('"')[0]
    line = line.replace("CHECK0026", "").strip()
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

before, _ = sql("select count(*)::int as n from public.special_order_requests")
sql(migration)
print(f"applied  0026 · requests before: {before[0]['n']}\n")

# ---------------------------------------------------------------------
FIXTURE = """
declare
  v_sku  text;
  v_id   uuid;
  v_ref  text;
  v_got  uuid;
  v_kind text;
begin
  select sku, id into v_sku, v_id from public.products order by sku limit 1;
"""

probe(
    "a single-product request now records the product",
    FIXTURE + """
  v_ref := public.submit_sales_request(jsonb_build_object(
    'kind', 'PRODUCT',
    'items', jsonb_build_array(jsonb_build_object('sku', v_sku, 'name', 'x', 'quantity', 1)),
    'full_name', 'CHECK0026', 'phone', '+995599000001'), '203.0.113.1');
  select product_id into v_got from public.special_order_requests where reference = v_ref;
  raise exception 'CHECK0026 linked=% matches=%',
    (v_got is not null), (v_got = v_id);
""",
    "linked=t matches=t",
)

probe(
    "a basket keeps no product, as the table says",
    FIXTURE + """
  v_ref := public.submit_sales_request(jsonb_build_object(
    'kind', 'CART',
    'items', jsonb_build_array(
      jsonb_build_object('sku', v_sku, 'name', 'x', 'quantity', 1),
      jsonb_build_object('sku', v_sku, 'name', 'y', 'quantity', 2)),
    'full_name', 'CHECK0026', 'phone', '+995599000002'), '203.0.113.2');
  select product_id, kind into v_got, v_kind
    from public.special_order_requests where reference = v_ref;
  raise exception 'CHECK0026 kind=% linked=%', v_kind, (v_got is not null);
""",
    "kind=CART linked=f",
)

probe(
    "an unknown SKU still files the request, with no link",
    FIXTURE + """
  v_ref := public.submit_sales_request(jsonb_build_object(
    'kind', 'PRODUCT',
    'items', jsonb_build_array(jsonb_build_object('sku', 'NO-SUCH-SKU', 'name', 'x', 'quantity', 1)),
    'full_name', 'CHECK0026', 'phone', '+995599000003'), '203.0.113.3');
  select product_id into v_got from public.special_order_requests where reference = v_ref;
  raise exception 'CHECK0026 filed=% linked=%', (v_ref is not null), (v_got is not null);
""",
    "filed=t linked=f",
)

# the landmine this migration exists to disarm: the client's `product.id` is a
# SLUG, and a slug cast to uuid would take the whole request down
probe(
    "a slug sent as product_id is ignored, not fatal",
    FIXTURE + """
  v_ref := public.submit_sales_request(jsonb_build_object(
    'kind', 'PRODUCT', 'product_id', 'juno-1066800',
    'items', jsonb_build_array(jsonb_build_object('sku', v_sku, 'name', 'x', 'quantity', 1)),
    'full_name', 'CHECK0026', 'phone', '+995599000004'), '203.0.113.4');
  select product_id into v_got from public.special_order_requests where reference = v_ref;
  raise exception 'CHECK0026 filed=% fellBackToSku=%',
    (v_ref is not null), (v_got = v_id);
""",
    "filed=t fellBackToSku=t",
)

probe(
    "a real uuid handed in is still honoured",
    FIXTURE + """
  v_ref := public.submit_sales_request(jsonb_build_object(
    'kind', 'PRODUCT', 'product_id', v_id::text,
    'items', jsonb_build_array(jsonb_build_object('sku', 'NO-SUCH-SKU', 'name', 'x', 'quantity', 1)),
    'full_name', 'CHECK0026', 'phone', '+995599000005'), '203.0.113.5');
  select product_id into v_got from public.special_order_requests where reference = v_ref;
  raise exception 'CHECK0026 used=%', (v_got = v_id);
""",
    "used=t",
)

# ---- nothing 0007 promised may have been lost -------------------------
probe(
    "the 90-second duplicate collapse still returns one reference",
    FIXTURE + """
  declare v_a text; v_b text; v_rows int;
  begin
    v_a := public.submit_sales_request(jsonb_build_object(
      'kind', 'PRODUCT',
      'items', jsonb_build_array(jsonb_build_object('sku', v_sku, 'name', 'x', 'quantity', 1)),
      'full_name', 'CHECK0026', 'phone', '+995599000006'), '203.0.113.6');
    v_b := public.submit_sales_request(jsonb_build_object(
      'kind', 'PRODUCT',
      'items', jsonb_build_array(jsonb_build_object('sku', v_sku, 'name', 'x', 'quantity', 1)),
      'full_name', 'CHECK0026', 'phone', '+995599000006'), '203.0.113.6');
    select count(*) into v_rows from public.special_order_requests
      where reference in (v_a, v_b);
    raise exception 'CHECK0026 same=% rows=%', (v_a = v_b), v_rows;
  end;
""",
    "same=t rows=1",
)

probe(
    "the hourly quota still refuses the sixth request from one address",
    FIXTURE + """
  declare i int; v_err text := 'none';
  begin
    for i in 1..6 loop
      begin
        perform public.submit_sales_request(jsonb_build_object(
          'kind', 'PRODUCT',
          'items', jsonb_build_array(jsonb_build_object('sku', v_sku, 'name', 'x', 'quantity', i)),
          'full_name', 'CHECK0026', 'phone', '+99559900001' || i::text), '203.0.113.7');
      exception when others then v_err := SQLERRM;
      end;
    end loop;
    raise exception 'CHECK0026 refused=%', v_err;
  end;
""",
    "refused=RATE_LIMITED",
)

probe(
    "the raw address is still never stored",
    FIXTURE + """
  declare v_hash text;
  begin
    v_ref := public.submit_sales_request(jsonb_build_object(
      'kind', 'PRODUCT',
      'items', jsonb_build_array(jsonb_build_object('sku', v_sku, 'name', 'x', 'quantity', 1)),
      'full_name', 'CHECK0026', 'phone', '+995599000020'), '203.0.113.20');
    select ip_hash into v_hash from public.special_order_requests where reference = v_ref;
    raise exception 'CHECK0026 hashed=% isRaw=%',
      (v_hash ~ '^[0-9a-f]{32}$'), (v_hash like '%203.0.113%');
  end;
""",
    "hashed=t isRaw=f",
)

after, _ = sql(
    "select count(*)::int as n from public.special_order_requests,"
    " (select 1) x"
)
left, _ = sql(
    "select count(*)::int as n from public.special_order_requests where full_name = 'CHECK0026'"
)
print(f"\nafter   requests: {after[0]['n']} · left by this check: {left[0]['n']}")
failures = results.count(False)
if after[0]["n"] != before[0]["n"] or left[0]["n"] != 0:
    print("FAIL — the fixtures did not roll back cleanly")
    failures += 1

print()
if failures:
    sys.exit(f"{failures} checks failed")
print(f"PASS — all {len(results)} scenarios, table unchanged.")
