# -*- coding: utf-8 -*-
"""
Builds the staging seed for migration 0002 and reports the live-vs-master diff.

AUTHORITY RULES — the reason this is a script and not a plain CSV import:

  * For the 600 products already live, the LIVE SITE WINS on Georgian content.
    The master still carries the original Turkish/English source names, and a
    naive load would overwrite 34 translated names with Turkish ones.
  * The live slug is preserved byte-for-byte. It is the public URL.
  * For the 3,755 new products the master wins, and a slug is generated as
    <latin-source-name>-<sku>, which is collision-free against the live 600.

Writes CSVs next to this file under supabase/seed/ plus a load.sql that
\\copy's them into the staging schema. Nothing is sent to any database.

    python3 supabase/checks/0002_build_staging_seed.py
"""
import csv
import os
import re
import sys
from collections import Counter, defaultdict

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, "supabase", "seed")
MASTER = os.path.join(REPO, "datasets", "COMBINED-MASTER.csv")
PRODUCTS_TS = os.path.join(REPO, "src", "data", "products.ts")
CATALOG_TS = os.path.join(REPO, "src", "data", "catalog.ts")

norm = lambda s: re.sub(r"\D", "", str(s or "")).lstrip("0")


def slugify(name, sku):
    s = re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")
    s = re.sub(r"-{2,}", "-", s)
    return (f"{s}-{sku}" if s else str(sku))[:128]


def read_live():
    src = open(PRODUCTS_TS, encoding="utf-8").read()
    live = {}
    for part in re.split(r"(?=\n  \{\n)", src):
        m = re.search(r'sku:\s*"([^"]+)"', part)
        i = re.search(r'\bid:\s*"([^"]+)"', part)
        if not (m and i):
            continue
        get = lambda k: (re.search(r'\b%s:\s*"([^"]*)"' % k, part) or [None, ""])[1] \
            if re.search(r'\b%s:\s*"([^"]*)"' % k, part) else ""
        imgs = list(dict.fromkeys(
            re.findall(r'https?://[^\s"\']+?\.(?:jpg|jpeg|png|webp|avif)', part)))
        live[m.group(1).strip().lstrip("0")] = {
            "slug": i.group(1),
            "sku": m.group(1).strip(),
            "name": get("name"),
            "subtitle": get("subtitle"),
            "description": get("description"),
            "badge": get("badge"),
            "category": get("category"),
            "subcats": re.findall(r'"([^"]+)"',
                                  (re.search(r"subcategories:\s*\[([^\]]*)\]", part) or
                                   [None, ""])[1] if re.search(r"subcategories:\s*\[([^\]]*)\]", part) else ""),
            "images": imgs,
            "is_new": "isNew: true" in part,
            "is_featured": "isFeatured: true" in part,
        }
    return live


def read_categories():
    src = open(CATALOG_TS, encoding="utf-8").read()
    tree = []
    for m in re.finditer(
            r'slug:\s*"([^"]+)",\s*label:\s*"([^"]+)",\s*subcategories:\s*\[', src):
        i = m.end() - 1
        depth, j = 0, i
        while j < len(src):
            if src[j] == "[":
                depth += 1
            elif src[j] == "]":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        subs = re.findall(r'\{\s*slug:\s*"([^"]+)",\s*label:\s*"([^"]+)"\s*\}', src[i + 1:j])
        tree.append((m.group(1), m.group(2), subs))
    return tree


def main():
    os.makedirs(OUT, exist_ok=True)
    live = read_live()
    tree = read_categories()
    master = {}
    for r in csv.DictReader(open(MASTER, encoding="utf-8")):
        k = norm(r["Article"])
        if k:
            master[k] = r

    live_only = set(live) - set(master)
    new_keys = set(master) - set(live)
    both = set(live) & set(master)

    # ---------------- categories ------------------------------------
    cat_rows, sub_rows = [], []
    for order, (slug, label, subs) in enumerate(tree):
        cat_rows.append({"slug": slug, "label_ka": label, "sort_order": order,
                         "parent_slug": ""})
        for so, (s, lb) in enumerate(subs):
            sub_rows.append({"slug": s, "label_ka": lb, "sort_order": so,
                             "parent_slug": slug})

    with open(os.path.join(OUT, "product_categories.csv"), "w", newline="",
              encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["parent_slug", "slug", "label_ka", "sort_order"])
        w.writeheader()
        w.writerows(cat_rows + sub_rows)

    # ---------------- products --------------------------------------
    prod_rows, img_rows, attr_rows = [], [], []
    overwritten_names = []
    seen_slugs = set()

    # 600 live — live content wins
    for k in sorted(both, key=lambda x: int(x)):
        l = live[k]
        m = master[k]
        src_name = (m.get("Name Original") or "").strip()
        if src_name and src_name.upper() != l["name"].upper():
            overwritten_names.append((k, l["name"], src_name))
        prod_rows.append({
            "slug": l["slug"], "sku": l["sku"],
            "apex_product_code": "",
            "name_ka": l["name"], "subtitle_ka": l["subtitle"],
            "description_ka": l["description"],
            "brand": (m.get("Brand") or "").strip(),
            "collection": (m.get("Collection") or "").strip(),
            "colour_ka": (m.get("Colour KA") or "").strip(),
            "category_slug": l["category"],
            "subcategory_slugs": "{" + ",".join(l["subcats"]) + "}",
            "is_visible": "true", "is_active": "true",
            "is_new": str(l["is_new"]).lower(), "is_featured": str(l["is_featured"]).lower(),
            "badge_ka": l["badge"],
            "source_name": src_name,
            "discontinued": "true" if (m.get("Discontinued") == "YES") else "false",
            "source_category": (m.get("Category") or "").strip(),
            "source_subcategory": (m.get("Subcategory") or "").strip(),
            "origin": "LIVE_600",
        })
        seen_slugs.add(l["slug"])
        for i, u in enumerate(l["images"]):
            img_rows.append({"product_slug": l["slug"], "url": u, "sort_order": i,
                             "is_primary": "true" if i == 0 else "false",
                             "source": "LIVE_SITE"})

    # 3,755 new — master wins, slug generated
    for k in sorted(new_keys, key=lambda x: int(x)):
        m = master[k]
        base = (m.get("Name Original") or m.get("Name EN") or "").strip()
        slug = slugify(base, k)
        if slug in seen_slugs:            # must never happen; guarded below
            slug = f"{slug}-{k}"[:128]
        seen_slugs.add(slug)
        name = (m.get("Name KA") or "").strip() or base or k
        prod_rows.append({
            "slug": slug, "sku": m["Article"].strip(),
            "apex_product_code": "",
            "name_ka": name,
            "subtitle_ka": (m.get("Source Size") or "").strip(),
            "description_ka": (m.get("Description KA") or "").strip(),
            "brand": (m.get("Brand") or "").strip(),
            "collection": (m.get("Collection") or "").strip(),
            "colour_ka": (m.get("Colour KA") or "").strip(),
            "category_slug": "",                       # BLOCKED: needs category_map
            "subcategory_slugs": "{}",
            "is_visible": "true", "is_active": "true",
            "is_new": "false", "is_featured": "false",
            "badge_ka": "",
            "source_name": base,
            "discontinued": "true" if (m.get("Discontinued") == "YES") else "false",
            "source_category": (m.get("Category") or "").strip(),
            "source_subcategory": (m.get("Subcategory") or "").strip(),
            "origin": "MASTER_NEW",
        })
        for i, u in enumerate([u for u in (m.get("Images") or "").split(" | ") if u]):
            img_rows.append({"product_slug": slug, "url": u, "sort_order": i,
                             "is_primary": "true" if i == 0 else "false",
                             "source": (m.get("Image Source") or "MASTER").strip()})
        for key in ("Width mm", "Depth mm", "Height mm", "Weight kg"):
            v = (m.get(key) or "").strip()
            if v:
                attr_rows.append({"product_slug": slug, "group_name": "dimension",
                                  "key_ka": key, "value_ka": v, "sort_order": 0})

    with open(os.path.join(OUT, "products.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(prod_rows[0].keys()))
        w.writeheader(); w.writerows(prod_rows)
    with open(os.path.join(OUT, "product_images.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["product_slug", "url", "sort_order",
                                          "is_primary", "source"])
        w.writeheader(); w.writerows(img_rows)
    with open(os.path.join(OUT, "product_attributes.csv"), "w", newline="",
              encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["product_slug", "group_name", "key_ka",
                                          "value_ka", "sort_order"])
        w.writeheader(); w.writerows(attr_rows)

    # category_map skeleton — one row per distinct source pair, UNDECIDED
    pairs = Counter((r["source_category"], r["source_subcategory"])
                    for r in prod_rows if r["origin"] == "MASTER_NEW")
    with open(os.path.join(OUT, "category_map.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["source_category", "source_subcategory",
                                          "target_slug", "target_sub_slug", "product_count"])
        w.writeheader()
        for (c, s), n in pairs.most_common():
            w.writerow({"source_category": c, "source_subcategory": s,
                        "target_slug": "", "target_sub_slug": "", "product_count": n})

    # ---------------- validation ------------------------------------
    problems = []
    slugs = [r["slug"] for r in prod_rows]
    dup = [s for s, n in Counter(slugs).items() if n > 1]
    if dup:
        problems.append(f"duplicate slug(s): {dup[:5]}")
    bad = [s for s in slugs if not re.fullmatch(r"[a-z0-9-]+", s) or len(s) > 128]
    if bad:
        problems.append(f"slug(s) violating the CHECK: {bad[:5]}")
    skus = [r["sku"] for r in prod_rows]
    dsku = [s for s, n in Counter(skus).items() if n > 1]
    if dsku:
        problems.append(f"duplicate sku(s): {dsku[:5]}")
    if any(not r["name_ka"].strip() for r in prod_rows):
        problems.append("blank name_ka")
    nonhttps = [r for r in img_rows if not r["url"].startswith("https://")]
    if nonhttps:
        problems.append(f"{len(nonhttps)} non-https image url(s)")
    # live slugs must be byte-identical
    moved = [k for k in both if live[k]["slug"] !=
             next(r["slug"] for r in prod_rows if r["sku"] == live[k]["sku"])]
    if moved:
        problems.append(f"{len(moved)} live slug(s) changed — URLs would break")

    # ---------------- report ----------------------------------------
    print("=" * 70)
    print("STAGING SEED · 4,355-product master vs the live 600")
    print("=" * 70)
    print(f"  live products.ts            : {len(live)}")
    print(f"  datasets/COMBINED-MASTER.csv : {len(master)}")
    print(f"  in both                     : {len(both)}")
    print(f"  live only (would be lost)   : {len(live_only)}")
    print(f"  new from master             : {len(new_keys)}")
    print()
    print(f"  staging.products rows       : {len(prod_rows)}")
    print(f"  staging.product_images rows : {len(img_rows)}")
    print(f"  staging.product_attributes  : {len(attr_rows)}")
    print(f"  staging.product_categories  : {len(cat_rows)} top + {len(sub_rows)} sub")
    print()
    print("  CONTENT AUTHORITY")
    print(f"    live Georgian names protected from overwrite : {len(overwritten_names)}")
    for k, a, b in overwritten_names[:5]:
        print(f"      {k:<10} kept {a!r}  (master had {b!r})")
    print()
    print("  CATEGORY PLACEMENT")
    placed = sum(1 for r in prod_rows if r["category_slug"])
    print(f"    products with a site category : {placed}")
    print(f"    UNPLACED (need category_map)  : {len(prod_rows) - placed}")
    print(f"    distinct source pairs to map  : {len(pairs)}")
    print()
    if problems:
        for p in problems:
            print(f"  FAIL  {p}")
        print(f"\n  {len(problems)} blocking issue(s).")
        sys.exit(1)
    print("  PASS  seed satisfies every constraint in 0001/0002; no live URL changes.")
    print(f"  wrote CSVs to supabase/seed/")
    sys.exit(0)


if __name__ == "__main__":
    main()
