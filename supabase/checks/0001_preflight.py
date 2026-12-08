# -*- coding: utf-8 -*-
"""
Preflight for migration 0001.

Validates the CURRENT catalogue in src/data against every constraint the
migration declares, so we learn about a violation here rather than halfway
through a load. Reads only; touches no database.

    python3 supabase/checks/0001_preflight.py
"""
import re
import sys
from collections import Counter, defaultdict

ROOT = "src/data"
SLUG = re.compile(r"^[a-z0-9-]+$")

failures = []
notes = []


def fail(msg):
    failures.append(msg)


def main():
    products_src = open(f"{ROOT}/products.ts", encoding="utf-8").read()
    catalog_src = open(f"{ROOT}/catalog.ts", encoding="utf-8").read()

    # ---------------- product_categories -----------------------------
    # top-level blocks look like:  { slug: "soft", label: "...", subcategories: [ {...} ] }
    # A non-greedy regex cannot split this: the subcategory arrays are nested,
    # so the bracket depth has to be counted.
    tree = []
    for m in re.finditer(r'slug:\s*"([^"]+)",\s*label:\s*"([^"]+)",\s*subcategories:\s*\[',
                         catalog_src):
        parent, label = m.group(1), m.group(2)
        i = m.end() - 1              # sits on the opening '['
        depth, j = 0, i
        while j < len(catalog_src):
            if catalog_src[j] == "[":
                depth += 1
            elif catalog_src[j] == "]":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        inner = catalog_src[i + 1:j]
        subs = re.findall(r'\{\s*slug:\s*"([^"]+)",\s*label:\s*"([^"]+)"\s*\}', inner)
        tree.append((parent, label, subs))

    if not tree:
        fail("could not parse any category from catalog.ts")
        report()
        return

    top_slugs = [p for p, _, _ in tree]
    notes.append(f"categories parsed: {len(tree)} top-level, "
                 f"{sum(len(s) for _, _, s in tree)} subcategories")

    # constraint: slug ~ ^[a-z0-9-]+$
    for p, lbl, subs in tree:
        if not SLUG.match(p):
            fail(f"category slug violates format: {p!r}")
        if not lbl.strip():
            fail(f"category {p} has a blank label")
        for s, sl in subs:
            if not SLUG.match(s):
                fail(f"subcategory slug violates format: {s!r}")
            if not sl.strip():
                fail(f"subcategory {s} has a blank label")

    # constraint: unique nulls not distinct (parent_id, slug)
    dup_top = [s for s, n in Counter(top_slugs).items() if n > 1]
    if dup_top:
        fail(f"duplicate TOP-LEVEL category slugs (would violate the unique index): {dup_top}")

    for p, _, subs in tree:
        names = [s for s, _ in subs]
        d = [s for s, n in Counter(names).items() if n > 1]
        if d:
            fail(f"duplicate subcategory slug(s) under {p}: {d}")

    # informational: the same slug under DIFFERENT parents is legal and expected
    across = defaultdict(set)
    for p, _, subs in tree:
        for s, _ in subs:
            across[s].add(p)
    repeated = {s: sorted(v) for s, v in across.items() if len(v) > 1}
    if repeated:
        notes.append(f"slugs repeating across parents (legal, scoped unique): {repeated}")

    # ---------------- products ---------------------------------------
    ids = re.findall(r'\bid:\s*"([^"]+)"', products_src)
    skus = re.findall(r'\bsku:\s*"([^"]+)"', products_src)
    names = re.findall(r'\bname:\s*"([^"]+)"', products_src)
    cats = re.findall(r'\bcategory:\s*"([^"]+)"', products_src)
    subs_raw = re.findall(r"subcategories:\s*\[([^\]]*)\]", products_src)

    notes.append(f"products parsed: {len(ids)} ids, {len(skus)} skus, {len(cats)} categories")

    if not (len(ids) == len(skus) == len(cats) == len(subs_raw)):
        fail(f"field counts disagree — ids={len(ids)} skus={len(skus)} "
             f"cats={len(cats)} subcats={len(subs_raw)}; the parser or the data is off")

    # constraint: products_slug_format + length 1..128
    for i in ids:
        if not SLUG.match(i):
            fail(f"product slug violates format: {i!r}")
        if not (1 <= len(i) <= 128):
            fail(f"product slug length out of range: {i!r} ({len(i)})")

    # constraint: unique index products_slug_key
    dup_slug = [s for s, n in Counter(ids).items() if n > 1]
    if dup_slug:
        fail(f"duplicate product slugs (would break /p/<slug>): {dup_slug}")

    # constraint: unique index products_sku_key
    dup_sku = [s for s, n in Counter(skus).items() if n > 1]
    if dup_sku:
        fail(f"duplicate SKUs (would violate products_sku_key): {dup_sku}")

    # constraint: products_sku_not_blank / name_not_blank
    if any(not s.strip() for s in skus):
        fail("at least one SKU is blank")
    if any(not n.strip() for n in names):
        fail("at least one product name is blank")

    # FK: products.category_id -> product_categories
    unknown_cat = sorted(set(cats) - set(top_slugs))
    if unknown_cat:
        fail(f"product categories with no matching top-level category: {unknown_cat}")

    # constraint: products_subcategory_slugs_format + resolvable within the category
    sub_by_parent = {p: {s for s, _ in subs} for p, _, subs in tree}
    bad_fmt, unresolved = set(), []
    for idx, block in enumerate(subs_raw):
        slugs = re.findall(r'"([^"]+)"', block)
        for s in slugs:
            if not SLUG.match(s):
                bad_fmt.add(s)
        if idx < len(cats):
            parent = cats[idx]
            for s in slugs:
                if s not in sub_by_parent.get(parent, set()):
                    unresolved.append((ids[idx] if idx < len(ids) else "?", parent, s))
    if bad_fmt:
        fail(f"subcategory slugs violate format: {sorted(bad_fmt)}")
    if unresolved:
        fail(f"{len(unresolved)} product subcategory slug(s) do not exist under the "
             f"product's own category, e.g. {unresolved[:5]}")

    # ---------------- product_images ---------------------------------
    img_urls = re.findall(r'https?://[^\s"\']+?\.(?:jpg|jpeg|png|webp|avif)', products_src)
    non_https = [u for u in img_urls if not u.startswith("https://")]
    if non_https:
        fail(f"{len(non_https)} image URL(s) are not https (violates product_images_url_is_https), "
             f"e.g. {non_https[:3]}")
    notes.append(f"image URLs referenced: {len(img_urls)} ({len(set(img_urls))} distinct)")

    report()


def report():
    print("=" * 66)
    print("PREFLIGHT · migration 0001 · catalogue foundation")
    print("=" * 66)
    for n in notes:
        print(f"  note   {n}")
    print()
    if failures:
        for f in failures:
            print(f"  FAIL   {f}")
        print(f"\n  {len(failures)} blocking issue(s). Do NOT run 0001 until these are resolved.")
        sys.exit(1)
    print("  PASS   the current catalogue satisfies every constraint in 0001.")
    sys.exit(0)


if __name__ == "__main__":
    main()
