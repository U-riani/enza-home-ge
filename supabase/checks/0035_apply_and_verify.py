# -*- coding: utf-8 -*-
"""
Applies 0035 and proves the consent is actually required — and recorded.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0035_apply_and_verify.py --apply

Without --apply it only verifies.

WHY THIS NEEDS REAL INSERTS. The sign-up call goes from the browser straight
to Supabase Auth, so the only enforcement that cannot be bypassed is the
`handle_new_user` trigger on `auth.users`. Whether it refuses, and whether it
refuses the RIGHT accounts, cannot be read off the schema — so each probe
inserts an auth user and rolls the transaction back.

The four things proved, and why each one matters:

  1. an e-mail/password registration WITHOUT consent is refused, and no auth
     user and no customer row survive it;
  2. one WITH consent is created, and the customer row carries the date and
     the wording version — a consent that is not recorded proves nothing;
  3. a STAFF account is still created without consent. The admin panel creates
     staff through the same trigger (migration 0020), and a refusal there would
     take the staff screen down with it;
  4. existing customers are untouched: nobody is given a consent date they
     never agreed on.
"""
import json, os, sys, urllib.error, urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0035_notifications_consent.sql")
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


def probe(name, body, marker):
    _, out = sql(f"do $$\n{body}\nend $$;", allow_error=True)
    text = str(out)
    check(name, marker in text, True)
    if marker not in text:
        print(f"        {text[:420]}")


if APPLY:
    print("applying 0035 …")
    sql(open(MIGRATION, encoding="utf-8").read())
    print("  applied\n")

print("verifying:")

cols, _ = sql("""
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'customers'
   and column_name in ('notifications_consent_at','notifications_consent_text')
 order by column_name;
""")
check("both consent columns exist", len(cols), 2)

before, _ = sql("""
select count(*)::int total,
       count(notifications_consent_at)::int with_consent
  from public.customers;
""")
print(f"        ({before[0]['total']} customers, {before[0]['with_consent']} with a consent date)")

# ---------------------------------------------------------------------
# A registration is an insert into auth.users. The columns below are the
# ones Supabase itself fills for an e-mail sign-up; `instance_id` and the
# empty strings are what its own GoTrue writes.
# ---------------------------------------------------------------------
SIGNUP = """
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated',
    'authenticated', 'check0035+' || clock_timestamp()::text || '@example.com', 'x',
    %s::jsonb, %s::jsonb, now(), now())
  returning id
"""

probe("a registration with no consent is refused", f"""
declare v_id uuid;
begin
  begin
    {SIGNUP % (chr(39) + '{"provider":"email"}' + chr(39), chr(39) + '{"first_name":"ნინო"}' + chr(39))}
    into v_id;
    raise exception 'CHECK0035 a registration without consent was accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '%NOTIFICATIONS_CONSENT_REQUIRED%' then raise; end if;
  end;
  raise exception 'CHECK0035 REFUSED';
""", "CHECK0035 REFUSED")

probe("consent is stored with its date and wording version", f"""
declare v_id uuid; v_at timestamptz; v_text text;
begin
  {SIGNUP % (chr(39) + '{"provider":"email"}' + chr(39),
             chr(39) + '{"first_name":"ნინო","notifications_consent":"true","notifications_consent_text":"notify-v1"}' + chr(39))}
  into v_id;
  select notifications_consent_at, notifications_consent_text
    into v_at, v_text from public.customers where id = v_id;
  if v_at is null then
    raise exception 'CHECK0035 the consent date was not recorded';
  end if;
  if v_text <> 'notify-v1' then
    raise exception 'CHECK0035 the wording version was not recorded (%)', v_text;
  end if;
  if (select first_name from public.customers where id = v_id) <> 'ნინო' then
    raise exception 'CHECK0035 the profile itself stopped being created';
  end if;
  raise exception 'CHECK0035 STORED';
""", "CHECK0035 STORED")

probe("a staff account is still created without consent", f"""
declare v_id uuid;
begin
  {SIGNUP % (chr(39) + '{"provider":"email"}' + chr(39),
             chr(39) + '{"full_name":"ლუკა","staff":"true"}' + chr(39))}
  into v_id;
  if not exists (select 1 from public.customers where id = v_id) then
    raise exception 'CHECK0035 the staff profile row was not created';
  end if;
  if (select notifications_consent_at from public.customers where id = v_id) is not null then
    raise exception 'CHECK0035 a staff account was given a consent date';
  end if;
  raise exception 'CHECK0035 STAFF OK';
""", "CHECK0035 STAFF OK")

probe("an OAuth sign-in is not refused, and records no consent", f"""
declare v_id uuid;
begin
  {SIGNUP % (chr(39) + '{"provider":"google"}' + chr(39),
             chr(39) + '{"first_name":"ანა"}' + chr(39))}
  into v_id;
  if (select notifications_consent_at from public.customers where id = v_id) is not null then
    raise exception 'CHECK0035 an OAuth account was given a consent date it never gave';
  end if;
  raise exception 'CHECK0035 OAUTH OK';
""", "CHECK0035 OAUTH OK")

after, _ = sql("""
select count(*)::int total,
       count(notifications_consent_at)::int with_consent,
       (select count(*)::int from auth.users where email like 'check0035%') as leftovers
  from public.customers;
""")
check("the probes left nothing behind",
      after[0], {"total": before[0]["total"],
                 "with_consent": before[0]["with_consent"], "leftovers": 0})

print()
if all(results):
    print(f"  {len(results)} checks passed")
else:
    print(f"  {results.count(False)} of {len(results)} FAILED")
    sys.exit(1)
