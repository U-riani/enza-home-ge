# -*- coding: utf-8 -*-
"""
Applies 0032 and proves the consultant rule, then rolls every probe back.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0032_apply_and_verify.py --apply

Without --apply it only verifies, so it is safe to run first to see where the
database stands.

RUN THIS BEFORE DEPLOYING. The order screen sends a consultant with every
status save and the history screen reads a `consultant` column from
`v_admin_history`. Neither crashes without the migration — PostgREST's
`select=*` simply returns the columns that exist — but until it has run, the
consultant cannot be saved and the journal's new column is empty on every row.

WHAT IS ACTUALLY BEING PROVED, and why each one needs a write rather than a
look at the schema:

  1. a consultant can be named, and the assignment leaves an audit row;
  2. an e-mail that is not an ACTIVE staff member is refused — otherwise the
     column fills with three spellings of one person and stops being countable;
  3. a status move on an order with no consultant is refused while staff
     accounts exist;
  4. 🔴 and the half that would be dropped in a refactor: with NO active staff
     the same move goes through. That is migration 0020's bootstrap rule. If it
     ever stops holding, every status change on a panel that has not created
     its first account is refused — the whole order screen stops working.

Every probe runs inside a `do $$ … $$` block that ends in an exception, so the
transaction rolls back: no order changes status, no consultant is assigned, no
audit row is left behind — and the bootstrap probe, which deactivates every
staff row, leaves them active. That last one is checked rather than assumed: a
rollback that did not happen would drop the whole panel back to the shared
password without a word.

The probes use an EXISTING active staff row. The first version inserted one for
a spare `auth.users` id — and this project has no spare auth user, so all four
write checks skipped themselves and the run reported success while proving
nothing. If the panel has no active staff yet, the write checks say so instead.
"""
import json, os, sys, urllib.error, urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0032_order_consultant.sql")
if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(query, allow_error=False):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{REF}/database/query",
        data=json.dumps({"query": query}).encode("utf-8"),
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        method="POST")
    try:
        with urllib.request.urlopen(req, timeout=300) as res:
            return json.loads(res.read().decode("utf-8") or "null"), None
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", "replace")
        if allow_error:
            return None, body
        sys.exit(f"query failed ({err.code}): {body[:600]}")


results = []


def check(name, got, want):
    ok = got == want
    results.append(ok)
    print(f"  {'ok  ' if ok else 'FAIL'}  {name}"
          + ("" if ok else f"\n        got {got!r}, want {want!r}"))


if APPLY:
    print("applying 0032 …")
    sql(open(MIGRATION, encoding="utf-8").read())
    print("  applied\n")

print("verifying:")

# ------------------------------------------------------------- the columns
cols, _ = sql("""
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'orders'
   and column_name in ('consultant_email','consultant_name',
                       'consultant_set_at','consultant_set_by')
 order by column_name;
""")
check("all four consultant columns exist", len(cols), 4)

fn, _ = sql("""
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'set_order_consultant';
""")
check("set_order_consultant exists", len(fn), 1)

idx, _ = sql("""
select indexname from pg_indexes
 where schemaname = 'public' and indexname = 'orders_consultant_idx';
""")
check("the consultant index exists", len(idx), 1)

view, _ = sql("""
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'v_admin_history'
   and column_name = 'consultant';
""")
check("the history view carries the consultant", len(view), 1)

totals, _ = sql("""
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'v_consultant_orders'
   and column_name in ('email','orders_total','value_total');
""")
check("the per-consultant totals view exists", len(totals), 3)

# ---------------------------------------------------- nothing was assigned
drift, _ = sql("select count(*)::int as n from public.orders where consultant_email is not null;")
print(f"        ({drift[0]['n']} order(s) already have a consultant)")

# ------------------------------------------------ the rule, proved by writes
#
# The subject is an EXISTING active staff row, not a freshly inserted one.
# First attempt inserted a staff row for a spare auth user — and there are no
# spare auth users on this project (both are staff already), so every write
# check skipped itself and the migration looked verified when the four rules
# that matter had not been exercised at all. An existing row needs no insert,
# touches no `auth.users`, and is what the panel will really use.
subject, _ = sql("""
select (select email from public.staff where is_active order by email limit 1) as staff_email,
       (select count(*) from public.staff where is_active)::int as active,
       (select count(*) from public.orders
         where consultant_email is null and status <> 'PENDING_APEX_CHECK')::int as orders;
""")
STAFF = subject[0]["staff_email"]
if subject[0]["orders"] == 0:
    print("  skip  no unassigned order to probe with — the write checks need one")
elif subject[0]["active"] == 0:
    print("  skip  no active staff row to probe with — the write checks need one")
else:
    print(f"        (probing with staff {STAFF})")
    _, probe = sql("""
    do $$
    declare
      v_mail  text;
      v_order uuid;
      v_name  text;
      v_rows  int;
    begin
      select email, full_name into v_mail, v_name
        from public.staff where is_active order by email limit 1;
      select id into v_order from public.orders
       where consultant_email is null and status <> 'PENDING_APEX_CHECK' limit 1;

      -- 3. a status move with no consultant is refused while staff exist
      begin
        perform public.set_order_status(v_order, 'PENDING_APEX_CHECK', 'check0032', '');
        raise exception 'CHECK0032 a status move was accepted with no consultant';
      exception when sqlstate 'P0001' then
        if sqlerrm not like '%CONSULTANT_REQUIRED%' then raise; end if;
      end;

      -- 2. an e-mail that is not active staff is refused
      begin
        perform public.set_order_consultant(v_order, 'nobody@example.com', 'check0032');
        raise exception 'CHECK0032 a stranger was accepted as consultant';
      exception when sqlstate 'P0001' then
        if sqlerrm not like '%CONSULTANT_NOT_STAFF%' then raise; end if;
      end;

      -- an empty consultant is refused too, rather than clearing the field
      begin
        perform public.set_order_consultant(v_order, '   ', 'check0032');
        raise exception 'CHECK0032 a blank consultant was accepted';
      exception when sqlstate 'P0001' then
        if sqlerrm not like '%CONSULTANT_REQUIRED%' then raise; end if;
      end;

      -- 1. the assignment itself, with the name read from the staff row and
      --    the address matched regardless of case
      perform public.set_order_consultant(v_order, upper(v_mail), 'check0032');
      if (select consultant_name from public.orders where id = v_order) <> v_name then
        raise exception 'CHECK0032 the name was not read from the staff row';
      end if;
      if (select consultant_email from public.orders where id = v_order) <> lower(v_mail) then
        raise exception 'CHECK0032 the e-mail was not stored in lower case';
      end if;
      if (select consultant_set_by from public.orders where id = v_order) <> 'check0032' then
        raise exception 'CHECK0032 the assigning account was not recorded';
      end if;

      select count(*) into v_rows from public.audit_log
       where entity_type = 'order' and entity_id = v_order::text
         and action = 'CONSULTANT' and changed_by = 'check0032';
      if v_rows <> 1 then
        raise exception 'CHECK0032 the assignment left % audit rows, not 1', v_rows;
      end if;

      -- re-assigning the same person is a no-op, not a second audit row
      perform public.set_order_consultant(v_order, v_mail, 'check0032');
      select count(*) into v_rows from public.audit_log
       where entity_type = 'order' and entity_id = v_order::text and action = 'CONSULTANT';
      if v_rows <> 1 then
        raise exception 'CHECK0032 re-assigning the same person wrote % rows', v_rows;
      end if;

      -- and the journal shows it
      if (select consultant from public.v_admin_history
           where entity_id = v_order::text and action = 'CONSULTANT' limit 1) <> v_name then
        raise exception 'CHECK0032 the journal does not show the consultant';
      end if;

      -- now the move goes through, and names the account that made it
      perform public.set_order_status(v_order, 'PENDING_APEX_CHECK', 'check0032', 'probe');
      if (select status from public.orders where id = v_order) <> 'PENDING_APEX_CHECK' then
        raise exception 'CHECK0032 the status did not move';
      end if;
      if not exists (select 1 from public.audit_log
                      where entity_id = v_order::text and action = 'STATUS'
                        and changed_by = 'check0032') then
        raise exception 'CHECK0032 the status move was not attributed';
      end if;

      -- the per-consultant totals count it
      if (select orders_total from public.v_consultant_orders
           where lower(email) = lower(v_mail)) < 1 then
        raise exception 'CHECK0032 the consultant totals do not count the order';
      end if;

      raise exception 'CHECK0032 OK';
    end $$;
    """, allow_error=True)
    check("a consultant can be named, is audited once, and unlocks the status move",
          "CHECK0032 OK" in str(probe), True)
    if "CHECK0032 OK" not in str(probe):
        print(f"        {str(probe)[:400]}")

    # 4. the bootstrap rule: no active staff, no requirement
    _, boot = sql("""
    do $$
    declare v_order uuid;
    begin
      select id into v_order from public.orders
       where consultant_email is null and status <> 'PENDING_APEX_CHECK' limit 1;

      -- the state of a panel that has not created its first account
      update public.staff set is_active = false;

      perform public.set_order_status(v_order, 'PENDING_APEX_CHECK', 'check0032', '');
      if (select status from public.orders where id = v_order) <> 'PENDING_APEX_CHECK' then
        raise exception 'CHECK0032 the status did not move';
      end if;
      raise exception 'CHECK0032 BOOTSTRAP OK';
    end $$;
    """, allow_error=True)
    check("with no active staff the status still moves (0020's bootstrap rule)",
          "CHECK0032 BOOTSTRAP OK" in str(boot), True)
    if "CHECK0032 BOOTSTRAP OK" not in str(boot):
        print(f"        {str(boot)[:400]}")

# --------------------------------------------- nothing was left behind
#
# The bootstrap probe deactivates every staff row before rolling back. If that
# rollback ever failed to happen, the panel would silently fall back to the
# shared password — so the count of active staff is checked, not assumed.
left, _ = sql("""
select (select count(*) from public.audit_log where changed_by = 'check0032')::int as audit,
       (select count(*) from public.orders where consultant_email is not null)::int as assigned,
       (select count(*) from public.orders where status = 'PENDING_APEX_CHECK')::int as moved;
""")
check("the probes left nothing behind",
      left[0], {"audit": 0, "assigned": 0, "moved": 0})
still, _ = sql("select count(*)::int as n from public.staff where is_active;")
check("the staff rows are still active after the bootstrap probe",
      still[0]["n"], subject[0]["active"])

print()
if all(results):
    print(f"  {len(results)} checks passed")
else:
    print(f"  {results.count(False)} of {len(results)} FAILED")
    sys.exit(1)
