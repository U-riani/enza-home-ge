# -*- coding: utf-8 -*-
"""
Applies 0033 and proves that a moved category takes its products with it.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0033_apply_and_verify.py --apply

Without --apply it only verifies, so it is safe to run first.

RUN THIS BEFORE DEPLOYING. The category screen calls `move_category` and reads
`member_count`; until the migration has run, the move button answers „ვერ
შეინახა" and every subcategory prints „0 პროდუქტი" as it does today.

WHAT IS PROVED, and why none of it can be checked by looking at the schema:

  1. a TOP-LEVEL category moved under another one takes its products with it —
     they get the new parent and this category's slug as their subcategory.
     Without that they point at a row that is no longer top-level and vanish
     from every listing on the site;
  2. a SUBCATEGORY moved to another parent takes its products — they are held
     by slug inside the OLD parent and would otherwise be left there, with the
     new subcategory page empty;
  3. a SUBCATEGORY moved to the top level collects its products into itself;
  4. the refusals: a third level, a category that would become its own parent,
     one that still has children, and a slug already taken at the destination;
  5. `member_count` is the real figure for a subcategory — the number the
     delete guard now reads.

🔴 EVERY PROBE MUST RUN. The 0032 verifier created its subject with an insert
that could not be satisfied on this project, so all four of its write checks
took a `skip` branch and it printed „6 checks passed" having proved nothing.
Here each probe works on the catalogue as it stands and ends in an exception,
so the transaction rolls back — and `check()` below counts a skip as a
FAILURE rather than letting it pass quietly.
"""
import json, os, sys, urllib.error, urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0033_move_category.sql")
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
    """A write that proves itself and rolls itself back."""
    _, out = sql(f"do $$\n{body}\nend $$;", allow_error=True)
    text = str(out)
    check(name, marker in text, True)
    if marker not in text:
        print(f"        {text[:500]}")


if APPLY:
    print("applying 0033 …")
    sql(open(MIGRATION, encoding="utf-8").read())
    print("  applied\n")

print("verifying:")

# the baseline the probes must return to: every product write below rolls back
base, _ = sql("select count(*)::int as n from public.products where admin_category_id is not null;")
PINNED = base[0]["n"]
print(f"        ({PINNED} product(s) already have a hand-set category)")

# ------------------------------------------------------------ the pieces
fn, _ = sql("""
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'move_category';
""")
check("move_category exists", len(fn), 1)

col, _ = sql("""
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'v_admin_categories'
   and column_name = 'member_count';
""")
check("the categories view carries member_count", len(col), 1)

# --------------------------------------------- member_count is the real figure
real, _ = sql("""
select c.slug,
       (select count(*)::int from public.products pr
         where pr.effective_category_id = c.parent_id
           and c.slug = any(coalesce(pr.effective_subcategory_slugs, '{}'::text[]))) as truth,
       v.member_count, v.product_count
  from public.product_categories c
  join public.v_admin_categories v on v.id = c.id
 where c.parent_id is not null
 order by truth desc limit 1;
""")
if real:
    row = real[0]
    check(f"the biggest subcategory ({row['slug']}) is counted",
          row["member_count"], row["truth"])
    check("…and product_count still says zero on it, which is why member_count exists",
          row["product_count"], 0)
else:
    check("a subcategory exists to count", False, True)

# ------------------------------------------------- 1. top-level → subcategory
#
# 🔴 THIS CASE CANNOT BE FOUND IN THE CATALOGUE, so it is built.
#
# The first version of this probe looked for a top-level category that has
# products and no children, and there is none: all eleven top-level categories
# have subcategories (measured 2026-11-14), so `move_category` would refuse
# every one of them with HAS_CHILDREN. The probe reported „no movable
# top-level category" and the most dangerous branch — the one where products
# would otherwise disappear from the whole site — went unproven.
#
# The owner WILL reach it: create a category, put products in it, then decide
# it belongs under another one. So the state is created here, moved, checked
# and rolled back.
probe("a top-level category moved under another takes its products", """
declare
  v_new uuid; v_to uuid; v_sku text; v_n int := 3; v_moved jsonb; v_here int;
begin
  -- a childless top-level category of its own
  insert into public.product_categories (parent_id, slug, label_ka, sort_order, is_active)
  values (null, 'check0033cat', 'check0033', 9999, true)
  returning id into v_new;

  -- three products that live in it, as a hand decision
  update public.products set admin_category_id = v_new, admin_subcategory_slugs = '{}'
   where sku in (select sku from public.products order by sku limit 3);
  select count(*) into v_here from public.products where effective_category_id = v_new;
  if v_here <> v_n then
    raise exception 'CHECK0033 setup put % products in the category, not %', v_here, v_n;
  end if;

  select id into v_to from public.product_categories
   where parent_id is null and id <> v_new
     and not exists (select 1 from public.product_categories k
                      where k.parent_id = id and k.slug = 'check0033cat')
   limit 1;

  v_moved := public.move_category(v_new, v_to, 'check0033');
  if (v_moved->>'moved')::int <> v_n then
    raise exception 'CHECK0033 moved % products, expected %', v_moved->>'moved', v_n;
  end if;

  -- they now sit in the NEW parent, under the moved category's own slug
  select count(*) into v_here from public.products
   where effective_category_id = v_to
     and 'check0033cat' = any(coalesce(effective_subcategory_slugs, '{}'::text[]));
  if v_here <> v_n then
    raise exception 'CHECK0033 % of % products arrived in the new parent', v_here, v_n;
  end if;
  -- and none was left pointing at a row that is no longer top-level
  if exists (select 1 from public.products where effective_category_id = v_new) then
    raise exception 'CHECK0033 products were left in a row the site cannot draw';
  end if;
  if (select parent_id from public.product_categories where id = v_new) <> v_to then
    raise exception 'CHECK0033 the category itself did not move';
  end if;
  -- the view agrees with what the site will show
  if (select member_count from public.v_admin_categories where id = v_new) <> v_n then
    raise exception 'CHECK0033 member_count disagrees after the move';
  end if;
  raise exception 'CHECK0033 TOP OK';
""", "CHECK0033 TOP OK")

# ------------------------------------------ 2. subcategory → another parent
probe("a subcategory moved to another parent takes its products", """
declare
  v_sub uuid; v_slug text; v_old uuid; v_to uuid; v_n int; v_moved jsonb; v_here int;
begin
  select c.id, c.slug, c.parent_id into v_sub, v_slug, v_old
    from public.product_categories c
   where c.parent_id is not null
     and (select count(*) from public.products p
           where p.effective_category_id = c.parent_id
             and c.slug = any(coalesce(p.effective_subcategory_slugs, '{}'::text[]))) > 0
   limit 1;
  if v_sub is null then raise exception 'CHECK0033 no populated subcategory'; end if;
  select count(*) into v_n from public.products
   where effective_category_id = v_old
     and v_slug = any(coalesce(effective_subcategory_slugs, '{}'::text[]));

  select c.id into v_to from public.product_categories c
   where c.parent_id is null and c.id <> v_old
     and not exists (select 1 from public.product_categories k
                      where k.parent_id = c.id and k.slug = v_slug)
   limit 1;

  v_moved := public.move_category(v_sub, v_to, 'check0033');
  if (v_moved->>'moved')::int <> v_n then
    raise exception 'CHECK0033 moved %, expected %', v_moved->>'moved', v_n;
  end if;
  select count(*) into v_here from public.products
   where effective_category_id = v_to
     and v_slug = any(coalesce(effective_subcategory_slugs, '{}'::text[]));
  if v_here <> v_n then
    raise exception 'CHECK0033 % of % products followed the subcategory', v_here, v_n;
  end if;
  -- and the view agrees, under the new parent
  if (select member_count from public.v_admin_categories where id = v_sub) <> v_n then
    raise exception 'CHECK0033 member_count disagrees after the move';
  end if;
  raise exception 'CHECK0033 SUB OK';
""", "CHECK0033 SUB OK")

# --------------------------------------------- 3. subcategory → top level
probe("a subcategory moved to the top level collects its products", """
declare
  v_sub uuid; v_slug text; v_old uuid; v_n int; v_moved jsonb; v_here int;
begin
  select c.id, c.slug, c.parent_id into v_sub, v_slug, v_old
    from public.product_categories c
   where c.parent_id is not null
     and (select count(*) from public.products p
           where p.effective_category_id = c.parent_id
             and c.slug = any(coalesce(p.effective_subcategory_slugs, '{}'::text[]))) > 0
     and not exists (select 1 from public.product_categories k
                      where k.parent_id is null and k.slug = c.slug)
   limit 1;
  if v_sub is null then raise exception 'CHECK0033 no subcategory free to go top-level'; end if;
  select count(*) into v_n from public.products
   where effective_category_id = v_old
     and v_slug = any(coalesce(effective_subcategory_slugs, '{}'::text[]));

  v_moved := public.move_category(v_sub, null, 'check0033');
  if (v_moved->>'moved')::int <> v_n then
    raise exception 'CHECK0033 moved %, expected %', v_moved->>'moved', v_n;
  end if;
  select count(*) into v_here from public.products where effective_category_id = v_sub;
  if v_here <> v_n then
    raise exception 'CHECK0033 % of % products became its own', v_here, v_n;
  end if;
  if exists (select 1 from public.products
              where effective_category_id = v_sub
                and coalesce(array_length(effective_subcategory_slugs, 1), 0) > 0) then
    raise exception 'CHECK0033 a product kept a subcategory slug it no longer has';
  end if;
  raise exception 'CHECK0033 TOP-LEVEL OK';
""", "CHECK0033 TOP-LEVEL OK")

# ------------------------------------------------------------ 4. the refusals
probe("a category cannot be put inside a subcategory", """
declare v_a uuid; v_sub uuid;
begin
  select id into v_sub from public.product_categories where parent_id is not null limit 1;
  select id into v_a from public.product_categories
   where parent_id is null
     and not exists (select 1 from public.product_categories k where k.parent_id = id)
   limit 1;
  begin
    perform public.move_category(v_a, v_sub, 'check0033');
    raise exception 'CHECK0033 a third level was accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '%PARENT_IS_SUBCATEGORY%' then raise; end if;
  end;
  raise exception 'CHECK0033 THIRD-LEVEL REFUSED';
""", "CHECK0033 THIRD-LEVEL REFUSED")

probe("a category with children cannot become a child", """
declare v_parent uuid; v_other uuid;
begin
  select parent_id into v_parent from public.product_categories
   where parent_id is not null limit 1;
  select id into v_other from public.product_categories
   where parent_id is null and id <> v_parent limit 1;
  begin
    perform public.move_category(v_parent, v_other, 'check0033');
    raise exception 'CHECK0033 a parent was demoted to a child';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '%HAS_CHILDREN%' then raise; end if;
  end;
  raise exception 'CHECK0033 HAS-CHILDREN REFUSED';
""", "CHECK0033 HAS-CHILDREN REFUSED")

probe("a category cannot be put inside itself", """
declare v_a uuid;
begin
  select id into v_a from public.product_categories where parent_id is null limit 1;
  begin
    perform public.move_category(v_a, v_a, 'check0033');
    raise exception 'CHECK0033 a category became its own parent';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '%CATEGORY_OWN_PARENT%' and sqlerrm not like '%HAS_CHILDREN%' then
      raise;
    end if;
  end;
  raise exception 'CHECK0033 SELF REFUSED';
""", "CHECK0033 SELF REFUSED")

probe("a move onto a slug that is taken is refused", """
declare v_sub uuid; v_slug text; v_old uuid; v_to uuid;
begin
  -- a subcategory, and another top-level parent to move it to
  select c.id, c.slug, c.parent_id into v_sub, v_slug, v_old
    from public.product_categories c where c.parent_id is not null limit 1;
  select id into v_to from public.product_categories
   where parent_id is null and id <> v_old limit 1;

  -- put a category with the SAME slug at the destination, then try the move
  insert into public.product_categories (parent_id, slug, label_ka, sort_order, is_active)
  values (v_to, v_slug, 'check0033', 9999, false);

  begin
    perform public.move_category(v_sub, v_to, 'check0033');
    raise exception 'CHECK0033 a duplicate slug was accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm not like '%SLUG_TAKEN%' then raise; end if;
  end;
  raise exception 'CHECK0033 SLUG REFUSED';
""", "CHECK0033 SLUG REFUSED")

# ------------------------------------------------- nothing was left behind
left, _ = sql("""
select (select count(*) from public.audit_log where changed_by = 'check0033')::int as audit,
       (select count(*) from public.product_categories where label_ka = 'check0033')::int as cats,
       (select count(*) from public.products where admin_category_id is not null)::int as pinned;
""")
check("the probes left nothing behind — no audit rows, no categories, no moved products",
      left[0], {"audit": 0, "cats": 0, "pinned": PINNED})

print()
if all(results):
    print(f"  {len(results)} checks passed")
else:
    print(f"  {results.count(False)} of {len(results)} FAILED")
    sys.exit(1)
