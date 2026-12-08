# -*- coding: utf-8 -*-
"""
Applies 0034 and proves the automatic grouping refuses what it should.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0034_apply_and_verify.py --apply
    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0034_apply_and_verify.py --group

`--apply` installs the function. `--group` then runs it for real; without it
the run is a dry one and writes nothing.

WHAT THE FUNCTION IS FOR. The owner asked for every product in the catalogue
to be grouped automatically so one item stops appearing as several cards. It
groups what can be grouped without hiding anything, and the numbers are the
honest part:

    name-stem families with 2+ products ... 390 (1,833 products)
    collapsing would HIDE a product ....... 201 (same size AND colour)
    a member with neither size nor colour .. 86
    several categories (collection names) .. 31
    several subcategories .................. 32
    grouped by this function ............... 56 families, 129 products

Grouping by name alone would take about 1,443 products out of the shop, most
of them not variants of anything: „legato" is 42 products in three categories,
„საშინაო ტექსტილი" is 49 unrelated items sharing a generic phrase, and „NOAH
ზეწარი 100x200" exists five times with no colour on any of them.

Two conditions here were written only after walking the result on live data,
and each one has a name:

  · the KEY carries the family's place („legato · bedroom/nightstands"), not
    just the stem. With the bare stem, families the rule had correctly
    separated by subcategory were merged back together — a dresser, a desk, a
    chandelier and a floor lamp in one group of twelve;
  · condition 7, that at least one axis has two distinct values. „riga" was
    two products, one sized 160x200 and one with no size, both ნაცრისფერი:
    nothing varied, so the page offered no chips and the family did nothing.
"""
import json, os, sys, urllib.error, urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
APPLY = "--apply" in sys.argv
GROUP = "--group" in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__))
MIGRATION = os.path.join(HERE, "..", "migrations", "0034_autogroup_variants.sql")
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
    print("applying 0034 …")
    sql(open(MIGRATION, encoding="utf-8").read())
    print("  applied\n")

print("verifying:")

fn, _ = sql("""
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'autogroup_variants';
""")
check("autogroup_variants exists", len(fn), 1)

# a dry run writes nothing — proved, not assumed
before, _ = sql("select count(*)::int n from public.products where variant_group is not null;")
dry, _ = sql("select public.autogroup_variants('check0034', true) as r;")
after, _ = sql("select count(*)::int n from public.products where variant_group is not null;")
check("a dry run changes nothing", after[0]["n"], before[0]["n"])
print(f"        (dry run: {dry[0]['r']['families']} families, {dry[0]['r']['products']} products)")

if GROUP:
    print("\n  running it for real …")
    done, _ = sql("select public.autogroup_variants('autogroup-0034', false) as r;")
    print(f"        wrote {done[0]['r']['products']} products "
          f"in {done[0]['r']['families']} families")

# ---------------------------------------------------- what is grouped now
state, _ = sql("""
select count(*)::int grouped, count(distinct variant_group)::int groups
  from public.products
 where variant_group is not null and is_visible and is_active;
""")
print(f"        ({state[0]['grouped']} products in {state[0]['groups']} groups)")

# ------------------------------------------- the rules, checked on the result
bad, _ = sql("""
with m as (
  select p.variant_group grp, p.sku,
         lower(btrim(coalesce(p.admin_overrides->'size'->>'value', p.size, ''))) sz,
         lower(btrim(coalesce(p.admin_overrides->'colour_ka'->>'value', p.colour_ka, ''))) col,
         p.effective_category_id cat,
         coalesce(p.effective_subcategory_slugs,'{}'::text[]) subs
    from public.products p
   where p.variant_group is not null and p.is_visible and p.is_active
     and exists (select 1 from public.audit_log a
                  where a.entity_id = p.sku and a.action = 'VARIANT_GROUP'
                    and a.changed_by = 'autogroup-0034'))
select
  count(*) filter (where n_twins > 0)::int  as with_twins,
  count(*) filter (where n_places > 1)::int as across_places,
  count(*) filter (where no_axis)::int      as without_an_axis,
  count(*) filter (where n < 2)::int        as too_small
from (
  select grp,
         count(*) n,
         count(*) - count(distinct (sz, col)) n_twins,
         count(distinct (cat, subs)) n_places,
         (count(distinct nullif(sz,'')) < 2 and count(distinct nullif(col,'')) < 2) no_axis
    from m group by grp) g;
""")
row = bad[0] if bad else {}
check("no automatic group holds two products the pickers cannot tell apart",
      row.get("with_twins"), 0)
check("no automatic group spans two category/subcategory places",
      row.get("across_places"), 0)
check("every automatic group has an axis with two values (condition 7)",
      row.get("without_an_axis"), 0)
check("no automatic group has fewer than two members", row.get("too_small"), 0)

# ------------------------------------------- a hand-made group is never touched
hand, _ = sql("""
select count(*)::int n from public.products p
 where p.variant_group is not null
   and not exists (select 1 from public.audit_log a
                    where a.entity_id = p.sku and a.action = 'VARIANT_GROUP'
                      and a.changed_by = 'autogroup-0034');
""")
print(f"        ({hand[0]['n']} product(s) grouped by hand, left alone)")

# re-running finds nothing new, which is what makes it safe after an import
again, _ = sql("select public.autogroup_variants('check0034', true) as r;")
check("re-running proposes nothing new (idempotent)", again[0]["r"]["products"], 0)

print()
if all(results):
    print(f"  {len(results)} checks passed")
else:
    print(f"  {results.count(False)} of {len(results)} FAILED")
    sys.exit(1)
