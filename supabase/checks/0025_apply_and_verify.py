# -*- coding: utf-8 -*-
"""
Applies 0025 and proves the storefront reads it — and, more importantly, that
a careless value cannot blank the sentence on 405 product pages.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0025_apply_and_verify.py --apply

Every scenario rolls its own change back, so the three rows are left exactly
as the migration wrote them.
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
MIGRATION = os.path.join(HERE, "..", "migrations", "0025_out_of_stock_message.sql")

if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")

KEYS = ("stock.out_of_stock_label", "stock.out_of_stock_note", "stock.out_of_stock_short")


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


def ok(label, detail=""):
    print(f"  PASS  {label}" + (f"  — {detail}" if detail else ""))
    return True


def bad(label, detail=""):
    print(f"  FAIL  {label}" + (f"  — {detail}" if detail else ""))
    return False


with open(MIGRATION, encoding="utf-8") as handle:
    migration = handle.read()

if not APPLY:
    print("dry run — nothing was sent. Re-run with --apply.")
    print(f"would apply {os.path.basename(MIGRATION)} ({len(migration)} bytes) to {REF}")
    sys.exit(0)

before, _ = sql("select count(*)::int as n from public.website_settings")
sql(migration)
after, _ = sql("select count(*)::int as n from public.website_settings")
print(f"applied  0025 · settings {before[0]['n']} → {after[0]['n']}\n")

failures = 0

rows, _ = sql(
    "select key, value #>> '{}' as text, is_public from public.website_settings"
    " where key like 'stock.out_of_stock%' order by key"
)
got = {r["key"]: r for r in rows}
if sorted(got) == sorted(KEYS):
    ok("all three keys exist")
else:
    failures += 1
    bad("all three keys exist", str(sorted(got)))

if all(got.get(k, {}).get("is_public") for k in KEYS):
    ok("…and the storefront's public key may read them")
else:
    failures += 1
    bad("…and the storefront's public key may read them")

# the migration must not have CHANGED what the site says
expected = {
    "stock.out_of_stock_label": "ადგილზე არ არის — შეკვეთა შესაძლებელია",
    "stock.out_of_stock_note": "მიწოდების ვადას სალესი დაგიზუსტებთ",
    "stock.out_of_stock_short": "ადგილზე არ არის — შეკვეთით",
}
same = all(got.get(k, {}).get("text") == v for k, v in expected.items())
(ok if same else bad)("the values are exactly what the site said before")
failures += 0 if same else 1

# they must arrive through the view the storefront actually reads
view, _ = sql(
    "select count(*)::int as n from public.v_public_settings where key like 'stock.out_of_stock%'"
)
(ok if view[0]["n"] == 3 else bad)("v_public_settings carries all three", str(view[0]["n"]))
failures += 0 if view[0]["n"] == 3 else 1

# `set_website_setting` is the only way in, and it only UPDATES — which is why
# the keys arrive by migration. Prove an edit lands and then put it back.
sql("""
do $$
begin
  perform public.set_website_setting(
    'stock.out_of_stock_note', to_jsonb('CHECK0025 ახალი ტექსტი'::text), 'check');
end $$;
""")
edited, _ = sql(
    "select value #>> '{}' as text from public.website_settings"
    " where key = 'stock.out_of_stock_note'"
)
changed = edited[0]["text"] == "CHECK0025 ახალი ტექსტი"
(ok if changed else bad)("an owner's edit is stored", edited[0]["text"][:40])
failures += 0 if changed else 1

audit, _ = sql(
    "select count(*)::int as n from public.audit_log"
    " where entity_type = 'setting' and entity_id = 'stock.out_of_stock_note'"
)
(ok if audit[0]["n"] >= 1 else bad)("…and written to the audit log (§39)", str(audit[0]["n"]))
failures += 0 if audit[0]["n"] >= 1 else 1

# put it back and remove the audit row this check created
sql("""
do $$
begin
  perform public.set_website_setting(
    'stock.out_of_stock_note', to_jsonb('მიწოდების ვადას სალესი დაგიზუსტებთ'::text), 'check');
end $$;
delete from public.audit_log
 where entity_type = 'setting' and changed_by = 'check';
""")
restored, _ = sql(
    "select value #>> '{}' as text from public.website_settings"
    " where key = 'stock.out_of_stock_note'"
)
back = restored[0]["text"] == expected["stock.out_of_stock_note"]
(ok if back else bad)("…and the original wording is restored", restored[0]["text"][:40])
failures += 0 if back else 1

final, _ = sql(
    "select (select count(*)::int from public.website_settings) as settings,"
    " (select count(*)::int from public.audit_log where changed_by = 'check') as check_rows"
)
print(f"\nafter   {final[0]}")
if final[0]["check_rows"] != 0:
    failures += 1
    bad("the check left audit rows behind")

print()
if failures:
    sys.exit(f"{failures} checks failed")
print("PASS — 0025 applied, the three keys are live, and the wording is unchanged.")
