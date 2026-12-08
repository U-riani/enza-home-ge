# -*- coding: utf-8 -*-
"""
Applies 0017 and proves it, in one command.

0017 replaces `v_order_item_returns` so that only ACCEPTED and COMPLETED
returns count. Replacing a view is easy to get wrong quietly — the statement
succeeds either way — so this script does not stop at "applied":

  1. applies the migration file verbatim;
  2. reads the view's own definition back and insists the FILTER is there;
  3. builds a real order with a REJECTED return, reads the view, flips the
     return to ACCEPTED, reads it again.

Step 3 runs inside a DO block that ends by raising its own result as an
exception. That is deliberate: the exception carries the two readings back to
this script AND rolls the whole fixture away, so the check leaves nothing
behind in a production database.

Expected, for a line of 2 units with 1 unit sent back:
  rejected=0/2  nothing came back; both units are still returnable
  accepted=1/1  one unit returned, one still returnable

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0017_apply_and_verify.py --apply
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
MIGRATION = os.path.join(
    HERE, "..", "migrations", "0017_returned_quantity_only_counts_accepted.sql"
)

if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(query, allow_error=False):
    """Run one query. `allow_error` returns the database's message instead of dying."""
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{REF}/database/query",
        data=json.dumps({"query": query}).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "Content-Type": "application/json",
        },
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


# ---------------------------------------------------------------------
# 1 — apply
# ---------------------------------------------------------------------
with open(MIGRATION, encoding="utf-8") as handle:
    migration = handle.read()

if not APPLY:
    print("dry run — nothing was sent. Re-run with --apply.")
    print(f"would apply {os.path.basename(MIGRATION)} ({len(migration)} bytes) to {REF}")
    sys.exit(0)

sql(migration)
print("1/3  0017 applied")

# ---------------------------------------------------------------------
# 2 — the view says so itself
# ---------------------------------------------------------------------
definition, _ = sql(
    "select pg_get_viewdef('public.v_order_item_returns'::regclass, true) as def"
)
body = (definition[0]["def"] if definition else "").upper()
if "FILTER" not in body or "RT.ID IS NOT NULL" not in body:
    sys.exit("2/3  FAIL — the view came back without the FILTER:\n" + body[:800])
print("2/3  the view filters on rt.id, as 0017 intends")

# ---------------------------------------------------------------------
# 3 — and it behaves that way, on a fixture that rolls itself back
# ---------------------------------------------------------------------
PROBE = """
do $$
declare
  v_order uuid;
  v_item  uuid;
  v_ret   uuid;
  v_rejected record;
  v_accepted record;
begin
  insert into public.orders (order_number, contact_name, phone, subtotal, total)
  values ('EH-0017CHECK', 'check 0017', '+995000000000', 1000, 1000)
  returning id into v_order;

  insert into public.order_items
    (order_id, sku_at_purchase, product_name_at_purchase,
     quantity, unit_price_at_purchase, line_total)
  values (v_order, 'CHK-0017', 'check 0017', 2, 500, 1000)
  returning id into v_item;

  insert into public.returns (order_id, status, reason)
  values (v_order, 'REJECTED', 'check 0017')
  returning id into v_ret;

  insert into public.return_items
    (return_id, order_item_id, quantity, unit_price, line_total)
  values (v_ret, v_item, 1, 500, 500);

  select returned_quantity, returnable_quantity into v_rejected
    from public.v_order_item_returns where order_item_id = v_item;

  update public.returns set status = 'ACCEPTED' where id = v_ret;

  select returned_quantity, returnable_quantity into v_accepted
    from public.v_order_item_returns where order_item_id = v_item;

  -- the result travels out as an error, which also undoes the fixture
  raise exception 'CHECK0017 rejected=%/% accepted=%/%',
    v_rejected.returned_quantity, v_rejected.returnable_quantity,
    v_accepted.returned_quantity, v_accepted.returnable_quantity;
end $$;
"""

_, message = sql(PROBE, allow_error=True)
if not message or "CHECK0017" not in message:
    sys.exit("3/3  FAIL — the probe did not report back:\n" + str(message)[:800])

reading = message[message.index("CHECK0017"):].split("\\n")[0].split('"')[0].strip()
print("3/3  " + reading)

ok = "rejected=0/2" in reading and "accepted=1/1" in reading
print()
if ok:
    print("PASS — a rejected return counts for nothing; accepting it returns 1 of 2.")
else:
    sys.exit(
        "FAIL — expected 'rejected=0/2 accepted=1/1'.\n"
        "       rejected=…/… is what the view reports while the return is REJECTED."
    )

# nothing to clean up: the exception rolled the fixture back
left, _ = sql(
    "select count(*)::int as n from public.orders where order_number = 'EH-0017CHECK'"
)
print(f"fixture left behind: {left[0]['n']} rows (must be 0)")
if left[0]["n"] != 0:
    sys.exit("FAIL — the fixture survived; delete order EH-0017CHECK by hand.")
