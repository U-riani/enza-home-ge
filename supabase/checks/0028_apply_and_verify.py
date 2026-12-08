# -*- coding: utf-8 -*-
"""
Applies 0028 and proves the size importer cannot do anything else.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0028_apply_and_verify.py --apply

Each scenario writes through the real function and rolls itself back.
"""
import json, os, sys, urllib.error, urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0028_erp_content_sizes.sql")
if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(query, allow_error=False):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{REF}/database/query",
        data=json.dumps({"query": query}).encode("utf-8"),
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        method="POST")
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
    if not message or "CHECK0028" not in message:
        print(f"  FAIL  {name}\n        no result: {str(message)[:300]}")
        results.append(False)
        return
    line = message[message.index("CHECK0028"):].split("\\n")[0].split('"')[0]
    line = line.replace("CHECK0028", "", 1).strip()
    ok = line.startswith(expected)
    print(f"  {'PASS' if ok else 'FAIL'}  {name}\n        {line}")
    if not ok:
        print(f"        expected: {expected}")
    results.append(ok)


with open(MIGRATION, encoding="utf-8") as fh:
    migration = fh.read()
if not APPLY:
    print(f"dry run — would apply {os.path.basename(MIGRATION)} ({len(migration)} bytes)")
    sys.exit(0)

COUNTS = """
select (select count(*) from public.products where size is not null)::int as sized,
       (select count(*) from public.integration_logs
         where integration_type = 'ERP_CONTENT_SIZES')::int               as runs
"""
sql(migration)
before, _ = sql(COUNTS)
print(f"applied  0028 · {before[0]}\n")

FIXTURE = """
declare
  v_sku text;
  v_res jsonb;
begin
  select sku into v_sku from public.products where is_visible and is_active order by sku limit 1;
"""

probe("a dry run writes nothing and journals nothing",
      FIXTURE + """
  v_res := public.apply_erp_sizes(
    jsonb_build_array(jsonb_build_object('sku', v_sku, 'size', 'CHECK0028-A')), 'check', true);
  raise exception 'CHECK0028 planned=% stored=% runs=%',
    v_res->>'filled',
    coalesce((select size from public.products where sku = v_sku), 'null'),
    (select count(*) from public.integration_logs where integration_type = 'ERP_CONTENT_SIZES');
""", "planned=1 stored=null runs=0")

probe("applying writes the size and journals the run",
      FIXTURE + """
  v_res := public.apply_erp_sizes(
    jsonb_build_array(jsonb_build_object('sku', v_sku, 'size', 'CHECK0028-B')), 'check', false);
  raise exception 'CHECK0028 stored=% status=%',
    (select size from public.products where sku = v_sku),
    (select status from public.integration_logs
      where integration_type = 'ERP_CONTENT_SIZES' order by started_at desc limit 1);
""", "stored=CHECK0028-B status=SUCCESS")

probe("running it twice changes nothing the second time",
      FIXTURE + """
  perform public.apply_erp_sizes(
    jsonb_build_array(jsonb_build_object('sku', v_sku, 'size', 'CHECK0028-C')), 'check', false);
  v_res := public.apply_erp_sizes(
    jsonb_build_array(jsonb_build_object('sku', v_sku, 'size', 'CHECK0028-C')), 'check', false);
  raise exception 'CHECK0028 filled=% changed=% unchanged=%',
    v_res->>'filled', v_res->>'changed', v_res->>'unchanged';
""", "filled=0 changed=0 unchanged=1")

# §10: the ERP does not decide what this shop sells
probe("a SKU the catalogue does not have is reported, never created",
      FIXTURE + """
  v_res := public.apply_erp_sizes(
    jsonb_build_array(jsonb_build_object('sku', 'NO-SUCH-SKU-0028', 'size', '1x1')),
    'check', false);
  raise exception 'CHECK0028 unknown=% created=% status=%',
    v_res->>'unknown',
    (select count(*) from public.products where sku = 'NO-SUCH-SKU-0028'),
    (select status from public.integration_logs
      where integration_type = 'ERP_CONTENT_SIZES' order by started_at desc limit 1);
""", "unknown=1 created=0 status=PARTIAL")

# the whole reason the override layer exists
probe("a hand correction is untouched by the import",
      FIXTURE + """
  update public.products
     set admin_overrides = jsonb_build_object('size',
           jsonb_build_object('value', 'CHECK0028-HAND', 'base', null,
                              'at', now()::text, 'by', 'check'))
   where sku = v_sku;
  perform public.apply_erp_sizes(
    jsonb_build_array(jsonb_build_object('sku', v_sku, 'size', 'CHECK0028-ERP')), 'check', false);
  raise exception 'CHECK0028 override=% base=%',
    (select admin_overrides->'size'->>'value' from public.products where sku = v_sku),
    (select size from public.products where sku = v_sku);
""", "override=CHECK0028-HAND base=CHECK0028-ERP")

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
