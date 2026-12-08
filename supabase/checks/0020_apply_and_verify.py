# -*- coding: utf-8 -*-
"""
Applies 0020 and proves it, including the property that makes it safe.

The most important thing to verify is not a permission — it is that applying
this changes NOTHING until someone creates an account. The panel has one
shared password today; if `staff` arrives non-empty, or if the enforcement
flips on by itself, the owner is locked out of their own panel with no way
back that does not involve me.

After that: the audit row cannot come apart from the change, the last active
owner cannot be removed, and a staff session cannot read the table that
decides what that session may do.

Fixtures create real `auth.users` rows and roll them back. That is deliberate:
`staff.id` references `auth.users`, so a fixture that fakes it would not be
testing the thing that will run in production.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0020_apply_and_verify.py --apply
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
MIGRATION = os.path.join(HERE, "..", "migrations", "0020_staff_roles.sql")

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
    if not message or "CHECK0020" not in message:
        print(f"  FAIL  {name}\n        no result came back: {str(message)[:500]}")
        return False
    line = message[message.index("CHECK0020"):].split("\\n")[0].split('"')[0]
    line = line.replace("CHECK0020", "").strip()
    ok = line.startswith(expected)
    print(f"  {'PASS' if ok else 'FAIL'}  {name}")
    print(f"        {line}")
    if not ok:
        print(f"        expected: {expected}")
    return ok


# two real auth users, rolled back with everything else
FIXTURE = """
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_err text;
  v_err2 text;
  v_n   integer;
  v_audit text;
  v_role text;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password,
                          email_confirmed_at, created_at, updated_at)
  values (v_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'check0020-a@example.com', 'x', now(), now(), now()),
         (v_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'check0020-b@example.com', 'x', now(), now(), now());
"""

SCENARIOS = []

SCENARIOS.append((
    "it ships inert: no accounts, nothing enforced, nothing in the table",
    """
declare
  v_rows integer;
  v_active integer;
begin
  select count(*) into v_rows   from public.staff;
  select count(*) into v_active from public.staff where is_active;
  raise exception 'CHECK0020 staff_rows=% active=% (both must be 0 — the panel keeps working on the shared password)',
    v_rows, v_active;
""",
    "staff_rows=0 active=0",
))

SCENARIOS.append((
    "§39 an account cannot be created without its audit row",
    FIXTURE + """
  perform public.add_staff(v_a, 'check0020-a@example.com', 'Check A', 'OWNER', 'test');

  select action || '/' || coalesce(new_value, '-') || '/' || coalesce(changed_by, '-')
    into v_audit
    from public.audit_log
   where entity_type = 'staff' and entity_id = v_a::text
   order by changed_at desc limit 1;

  raise exception 'CHECK0020 role=% active=% audit=% subject=%',
    (select role from public.staff where id = v_a),
    (select is_active from public.staff where id = v_a),
    v_audit,
    (select subject from public.v_admin_history
      where entity_id = v_a::text order by changed_at desc limit 1);
""",
    "role=OWNER active=t audit=CREATE/OWNER/test subject=Check A · check0020-a@example.com",
))

SCENARIOS.append((
    "the last active owner cannot be removed or demoted",
    FIXTURE + """
  perform public.add_staff(v_a, 'check0020-a@example.com', 'Check A', 'OWNER', 'test');
  perform public.add_staff(v_b, 'check0020-b@example.com', 'Check B', 'SALES', 'test');

  begin
    perform public.set_staff_active(v_a, false, 'test');
    v_err := 'DEACTIVATED THE LAST OWNER';
  exception when others then v_err := sqlerrm; end;

  begin
    perform public.set_staff_role(v_a, 'VIEWER', 'test');
    v_err2 := 'DEMOTED THE LAST OWNER';
  exception when others then v_err2 := sqlerrm; end;

  -- with a second owner in place, both become possible
  perform public.set_staff_role(v_b, 'OWNER', 'test');
  perform public.set_staff_active(v_a, false, 'test');

  raise exception 'CHECK0020 deactivate=[%] demote=[%] then_active=% owners_left=%',
    v_err, v_err2,
    (select is_active from public.staff where id = v_a),
    (select count(*) from public.staff where role = 'OWNER' and is_active);
""",
    "deactivate=[LAST_OWNER] demote=[LAST_OWNER] then_active=f owners_left=1",
))

SCENARIOS.append((
    "a role change is audited with both values, and a no-op writes nothing",
    FIXTURE + """
  perform public.add_staff(v_a, 'check0020-a@example.com', 'Check A', 'OWNER', 'test');
  perform public.add_staff(v_b, 'check0020-b@example.com', 'Check B', 'VIEWER', 'test');

  perform public.set_staff_role(v_b, 'SALES', 'owner@example.com');
  perform public.set_staff_role(v_b, 'SALES', 'owner@example.com');  -- same role again

  select count(*) into v_n from public.audit_log
   where entity_type = 'staff' and entity_id = v_b::text and action = 'ROLE';
  select old_value || '→' || new_value || ' by ' || changed_by into v_audit
    from public.audit_log
   where entity_type = 'staff' and entity_id = v_b::text and action = 'ROLE'
   order by changed_at desc limit 1;

  perform public.log_staff_password_reset(v_b, 'owner@example.com');

  raise exception 'CHECK0020 role_rows=% (want 1) trail=[%] password_rows=%',
    v_n, v_audit,
    (select count(*) from public.audit_log
      where entity_type = 'staff' and entity_id = v_b::text and action = 'PASSWORD');
""",
    "role_rows=1 (want 1) trail=[VIEWER→SALES by owner@example.com] password_rows=1",
))

SCENARIOS.append((
    "an unknown role or a missing auth user is refused",
    FIXTURE + """
  begin
    perform public.add_staff(gen_random_uuid(), 'nobody@example.com', 'Nobody', 'OWNER', 'test');
    v_err := 'ACCEPTED A MISSING AUTH USER';
  exception when others then v_err := sqlerrm; end;

  begin
    perform public.add_staff(v_a, 'check0020-a@example.com', 'Check A', 'SUPERUSER', 'test');
    v_err2 := 'ACCEPTED AN UNKNOWN ROLE';
  exception when others then
    v_err2 := case when sqlerrm like '%staff_role_known%' then 'ROLE_REFUSED' else sqlerrm end;
  end;

  raise exception 'CHECK0020 missing_user=[%] unknown_role=[%]', v_err, v_err2;
""",
    "missing_user=[AUTH_USER_NOT_FOUND] unknown_role=[ROLE_REFUSED]",
))

SCENARIOS.append((
    "a staff session cannot read the table that decides what it may do",
    FIXTURE + """
  perform public.add_staff(v_a, 'check0020-a@example.com', 'Check A', 'OWNER', 'test');

  set local role authenticated;
  begin
    select count(*)::text into v_err from public.staff;
  exception when others then v_err := sqlerrm; end;
  begin
    select count(*)::text into v_err2 from public.v_admin_staff;
  exception when others then
    v_err2 := case when sqlerrm like '%permission denied%' then 'DENIED' else sqlerrm end;
  end;

  raise exception 'CHECK0020 as_authenticated staff=[%] v_admin_staff=[%]', v_err, v_err2;
""",
    "as_authenticated staff=[0] v_admin_staff=[DENIED]",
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
select (select count(*) from auth.users)::int   as auth_users,
       (select count(*) from public.audit_log)::int as audit_rows,
       (select count(*) from public.orders)::int as orders,
       (select count(*) from public.products)::int as products
"""

before, _ = sql(COUNTS)
print("before  ", before[0])

sql(migration)
print("applied  0020\n")

failures = 0
for name, body, expected in SCENARIOS:
    if not probe(name, body, expected):
        failures += 1

after, _ = sql(COUNTS)
print("\nafter   ", after[0])
if after[0] != before[0]:
    print("FAIL — the fixtures did not roll back cleanly")
    failures += 1

# and the inert property again, AFTER everything above has run
final, _ = sql("select count(*)::int as staff_rows from public.staff")
print("staff   ", final[0], "(must be 0: the panel still runs on the shared password)")
if final[0]["staff_rows"] != 0:
    failures += 1

print()
if failures:
    sys.exit(f"{failures} of {len(SCENARIOS)} scenarios failed")
print(f"PASS — all {len(SCENARIOS)} scenarios, database unchanged.")
