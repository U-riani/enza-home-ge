# -*- coding: utf-8 -*-
"""
Maps every Enza/Yataş source category onto the site's own category tree and
applies the result to staging.products.

Resolution order per product — first hit wins:

  1. an exact (source_category, source_subcategory) rule
  2. a source_category rule
  3. the master's own breadcrumb, first segment

Step 3 is what rescues the 222 products that carry no source category at all,
and the 35 `Takım` rows that are series sets split between the dining room and
the bedroom. The breadcrumb is Enza's own taxonomy, so it is evidence, not a
guess.

Anything still unresolved is left with category_id = NULL and reported, rather
than being forced into a bucket where it does not belong.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0003_map_categories.py [--apply]
"""
import csv
import html
import json
import os
import re
import sys
import urllib.error
import urllib.request
from collections import Counter, defaultdict

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
APPLY = "--apply" in sys.argv

if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(q):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{REF}/database/query",
        data=json.dumps({"query": q}).encode(),
        headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"},
        method="POST")
    try:
        return json.loads(urllib.request.urlopen(req, timeout=180).read().decode())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{e.code}: {e.read(700).decode('utf-8', 'ignore')}")


lit = lambda v: "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"

# =====================================================================
# 1. category-level mapping — source_category → site category slug
# =====================================================================
CAT = {
    # ---- textile -----------------------------------------------------
    "Ev Tekstili": "textile", "Textile": "textile", "Nevresim Grubu": "textile",
    "Çarşaf ve Yastık Kılıfı": "textile", "Yatak Örtüsü Grubu": "textile",
    "Pike Grubu": "textile", "Yorgan": "textile", "Yastık": "textile",
    "Yastık Kılıfı": "textile", "Yastık Koruyucu": "textile", "Alez": "textile",
    "Battaniye": "textile", "Banyo Grubu": "textile", "Tekstil Seti": "textile",
    "Renkli Ev Tekstili Tamamlayıcı": "textile", "Beyaz Ev Tekstili": "textile",
    "Uyku Pedi": "textile", "Yorgan Yastık Set": "textile",
    # ---- soft furniture ---------------------------------------------
    "Koltuk": "soft", "Koltuk Set": "soft", "Köşe": "soft", "Köşe Set": "soft",
    "Döşemeli": "soft", "Soft furniture": "soft", "Soft Furniture": "soft",
    "Dinlenme": "soft", "Puf": "soft", "Daybed": "soft",
    # ---- dining ------------------------------------------------------
    "Yemek Odası": "dining", "TV Ünitesi": "dining",
    # ---- bedroom -----------------------------------------------------
    "Yatak Odası": "bedroom", "Baza": "bedroom", "Base": "bedroom",
    "Karyola": "bedroom", "Başlıklı Baza": "bedroom", "Başlıklı Karyola": "bedroom",
    "Başlık": "bedroom", "Baza Aksesuarı": "bedroom", "Şifonyer": "bedroom",
    "Antre": "bedroom",
    # ---- mattress ----------------------------------------------------
    "Yetişkin Yatak": "mattress", "Bebek Yatak": "mattress",
    "Mattress": "mattress", "Yatak": "mattress",
    # ---- extra -------------------------------------------------------
    "Sehpa": "extra", "Mutfak": "extra", "Kitaplık": "extra",
    # ---- youth -------------------------------------------------------
    "Genç Odası": "youth",
    # ---- rugs / lighting / accessories -------------------------------
    "Carpet": "rugs", "Halı": "rugs",
    "Lighting": "lighting", "Yer Aydınlatması": "lighting",
    "Masaüstü Aydınlatması": "lighting", "Tavan Aydınlatması": "lighting",
    "Dekoratif": "accessories", "Accessory": "accessories",
    # "Pet Yatak" is deliberately absent — the site tree has no pet category.
}

# =====================================================================
# 2. exact (category, subcategory) refinements, incl. the whole `Modular`
#    family, whose placement is decided entirely by the subcategory.
# =====================================================================
SUB = {
    # --- Modular: one source category, many destinations ---------------
    ("Modular", "Coffee Table"): ("extra", "coffee-tables"),
    ("Modular", "Side Table"): ("extra", "side-tables"),
    ("Modular", "Mirror"): ("bedroom", "mirrors"),
    ("Modular", "Night Stand"): ("bedroom", "nightstands"),
    ("Modular", "Night Table"): ("bedroom", "nightstands"),
    ("Modular", "Dresser"): ("bedroom", "dressers"),
    ("Modular", "Wardrobe"): ("bedroom", "wardrobes"),
    ("Modular", "Bed"): ("bedroom", "beds"),
    ("Modular", "Base"): ("bedroom", "beds"),
    ("Modular", "Headboard"): ("bedroom", "beds"),
    ("Modular", "Footboard"): ("bedroom", "beds"),
    ("Modular", "Backrest"): ("bedroom", "beds"),
    ("Modular", "Tv Unit"): ("dining", "tv-units"),
    ("Modular", "Tv Shelf"): ("dining", "tv-stands"),
    ("Modular", "Dining Table"): ("dining", "tables"),
    ("Modular", "Top Table"): ("dining", "tables"),
    ("Modular", "Tob Table Buffet"): ("dining", "consoles"),
    ("Modular", "Long Buffet"): ("dining", "consoles"),
    ("Modular", "Floated"): ("dining", "consoles"),
    ("Modular", "Chair"): ("dining", "chairs-wood"),
    ("Modular", "chair"): ("dining", "chairs-wood"),
    ("Modular", "Working table"): ("youth", "desks"),
    ("Modular", "Bookshelf"): ("extra", "bookcases"),
    ("Modular", "Accessory"): ("accessories", "objects"),
    # --- textile detail ------------------------------------------------
    ("Textile", "Duvet Cover Set"): ("textile", "bedding"),
    ("Textile", "Fitted Sheet"): ("textile", "bedding"),
    ("Textile", "Bed Sheet"): ("textile", "bedding"),
    ("Textile", "Pillow Case"): ("textile", "bedding"),
    ("Textile", "Sleep Set"): ("textile", "bedding"),
    ("Textile", "Family Set"): ("textile", "bedding"),
    ("Textile", "Baby Set"): ("textile", "bedding"),
    ("Textile", "Baby Duvet Cover Set"): ("textile", "bedding"),
    ("Textile", "Baby Sleep set"): ("textile", "bedding"),
    ("Textile", "Pique Set"): ("textile", "bedding"),
    ("Textile", "Bedspread Set"): ("textile", "bedding"),
    ("Textile", "Quilt"): ("textile", "duvets"),
    ("Textile", "Duvet"): ("textile", "duvets"),
    ("Textile", "Baby Quilt"): ("textile", "duvets"),
    ("Textile", "Quilt&pillow Set"): ("textile", "duvets"),
    ("Textile", "Quilt&Wool Set"): ("textile", "duvets"),
    ("Textile", "Pillow"): ("textile", "pillows"),
    ("Textile", "Baby Pillow"): ("textile", "pillows"),
    ("Textile", "Decorative Pillow"): ("textile", "pillows"),
    ("Textile", "Blanket"): ("textile", "blankets"),
    ("Textile", "Armchair Shawl"): ("textile", "blankets"),
    ("Textile", "Bath Towel"): ("textile", "towels"),
    ("Textile", "Hand Towel"): ("textile", "towels"),
    ("Textile", "Guest Towel"): ("textile", "towels"),
    ("Textile", "Bath Mat"): ("textile", "towels"),
    ("Nevresim Grubu", "Nevresim Takımı"): ("textile", "bedding"),
    ("Nevresim Grubu", "Nevresim Seti"): ("textile", "bedding"),
    ("Nevresim Grubu", "Nevresim"): ("textile", "bedding"),
    ("Çarşaf ve Yastık Kılıfı", "Çarşaf"): ("textile", "bedding"),
    ("Çarşaf ve Yastık Kılıfı", "Yastık Kılıfı"): ("textile", "bedding"),
    ("Yatak Örtüsü Grubu", "Yatak Örtüsü Seti"): ("textile", "bedding"),
    ("Yatak Örtüsü Grubu", "Yatak Örtüsü Takımı"): ("textile", "bedding"),
    ("Yatak Örtüsü Grubu", "Yatak Örtüsü"): ("textile", "bedding"),
    ("Tekstil Seti", "Çeyiz Seti"): ("textile", "bedding"),
    ("Tekstil Seti", "Uyku Seti"): ("textile", "bedding"),
    ("Tekstil Seti", "Battaniyeli Nevresim Takımı"): ("textile", "bedding"),
    ("Tekstil Seti", "Yatak Örtülü Nevresim Takımı"): ("textile", "bedding"),
    ("Tekstil Seti", "Family Set"): ("textile", "bedding"),
    ("Tekstil Seti", "Bebek Seti"): ("textile", "bedding"),
    ("Banyo Grubu", "Banyo Havlusu"): ("textile", "towels"),
    ("Banyo Grubu", "El Havlusu"): ("textile", "towels"),
    ("Banyo Grubu", "Misafir Havlusu"): ("textile", "towels"),
    ("Banyo Grubu", "Banyo Paspası"): ("textile", "towels"),
    ("Renkli Ev Tekstili Tamamlayıcı", "Kırlent"): ("textile", "pillows"),
    ("Renkli Ev Tekstili Tamamlayıcı", "Kırlent Kılıfı"): ("textile", "pillows"),
    ("Renkli Ev Tekstili Tamamlayıcı", "Koltuk Şalı"): ("textile", "blankets"),
    ("Beyaz Ev Tekstili", "Yastık"): ("textile", "pillows"),
    # --- soft furniture detail ----------------------------------------
    ("Koltuk", "Berjer"): ("soft", "armchairs"),
    ("Koltuk", "Berjer - Döner Ayaklı"): ("soft", "armchairs"),
    ("Koltuk", "Berjer Döner - Başlıklı"): ("soft", "armchairs"),
    ("Koltuk", "Berjer Kolsuz"): ("soft", "armchairs"),
    ("Koltuk", "Berjer Metal"): ("soft", "armchairs"),
    ("Koltuk", "2'li Koltuk"): ("soft", "sofa-2"),
    ("Koltuk", "2,5'lu Koltuk"): ("soft", "sofa-2"),
    ("Koltuk", "3'lü Koltuk"): ("soft", "sofa-3"),
    ("Koltuk", "4'lü Koltuk"): ("soft", "sofa-3"),
    ("Koltuk", "2'li Yataklı Koltuk"): ("soft", "sofa-beds"),
    ("Koltuk", "3'lü Yataklı Koltuk"): ("soft", "sofa-beds"),
    ("Koltuk", "Puf"): ("soft", "poufs"),
    ("Koltuk Set", "2'li Koltuk"): ("soft", "sofa-sets"),
    ("Koltuk Set", "3'lü Koltuk"): ("soft", "sofa-sets"),
    ("Koltuk Set", "Berjer"): ("soft", "sofa-sets"),
    ("Puf", "Salon Pufu"): ("soft", "poufs"),
    ("Puf", "Ayakucu Pufu"): ("soft", "poufs"),
    ("Köşe", "Puf"): ("soft", "poufs"),
    ("Dinlenme", "TV Koltuğu - Lift Mekanizmalı"): ("soft", "tv-chairs"),
    ("Soft furniture", "Armchair"): ("soft", "armchairs"),
    ("Soft Furniture", "Armchair"): ("soft", "armchairs"),
    ("Soft furniture", "2 Seater Sofa"): ("soft", "sofa-2"),
    ("Soft furniture", "3 Seater Sofa"): ("soft", "sofa-3"),
    ("Soft furniture", "Corner Set"): ("soft", "corner-sofas"),
    # --- dining / extra detail -----------------------------------------
    ("Yemek Odası", "Yemek Masası"): ("dining", "tables"),
    ("Yemek Odası", "Sandalye"): ("dining", "chairs-wood"),
    ("Yemek Odası", "Sandalye Ahşap Ayaklı"): ("dining", "chairs-wood"),
    ("Yemek Odası", "Sandalye Kolçaklı"): ("dining", "chairs-wood"),
    ("Yemek Odası", "Sandalye Alternatif"): ("dining", "chairs-wood"),
    ("Yemek Odası", "Sandalye Metal Ayaklı"): ("dining", "chairs-metal"),
    ("Yemek Odası", "Konsol"): ("dining", "consoles"),
    ("Yemek Odası", "Konsol Aynası"): ("dining", "mirrors"),
    ("Yemek Odası", "Bank"): ("dining", "chairs-wood"),
    ("TV Ünitesi", "TV Sehpası"): ("dining", "tv-stands"),
    ("TV Ünitesi", "Duvar Modülleri"): ("dining", "tv-units"),
    ("Sehpa", "Orta Sehpa"): ("extra", "coffee-tables"),
    ("Sehpa", "Yan Sehpa"): ("extra", "side-tables"),
    ("Sehpa", "Zigon Sehpa"): ("extra", "nested-tables"),
    ("Mutfak", "Mutfak Masası"): ("extra", "kitchen-tables"),
    ("Mutfak", "Mutfak Sandalyesi"): ("extra", "kitchen-chairs"),
    ("Kitaplık", "Kitaplık"): ("extra", "bookcases"),
    ("Antre", "Dresuar"): ("bedroom", "vanities"),
    # --- bedroom detail -------------------------------------------------
    ("Yatak Odası", "Dolap"): ("bedroom", "wardrobes"),
    ("Yatak Odası", "Şifonyer"): ("bedroom", "dressers"),
    ("Yatak Odası", "Yüksek Şifonyer"): ("bedroom", "dressers"),
    ("Yatak Odası", "Komodin"): ("bedroom", "nightstands"),
    ("Yatak Odası", "Makyaj Masası"): ("bedroom", "vanities"),
    ("Yatak Odası", "Şifonyer Aynası"): ("bedroom", "mirrors"),
    ("Baza", "Sandıklı"): ("bedroom", "beds"),
    ("Base", "Headboard"): ("bedroom", "beds"),
    ("Base", "Base"): ("bedroom", "beds"),
    ("Karyola", "Karyola"): ("bedroom", "beds"),
    ("Başlıklı Baza", "Sandıklı"): ("bedroom", "beds"),
    ("Başlıklı Karyola", "Başlıklı Karyola"): ("bedroom", "beds"),
    # --- mattress detail -------------------------------------------------
    ("Yetişkin Yatak", "Yaylı Yatak"): ("mattress", "pocket"),
    ("Yetişkin Yatak", "Yaysız Yatak"): ("mattress", "visco"),
    ("Yetişkin Yatak", "Hibrit Yatak"): ("mattress", "hybrid"),
    ("Yetişkin Yatak", "Sünger Yatak"): ("mattress", "visco"),
    ("Bebek Yatak", "Yaylı Yatak"): ("mattress", "pocket"),
    ("Bebek Yatak", "Yaysız Yatak"): ("mattress", "visco"),
    ("Mattress", "Mattress"): ("mattress", "pocket"),
    ("Mattress", "Baby Mattress"): ("mattress", "pocket"),
    # --- youth ------------------------------------------------------------
    ("Genç Odası", "Çalışma Masaları"): ("youth", "desks"),
    ("Genç Odası", "Sandalye Çalışma"): ("youth", "desk-chairs"),
    ("Genç Odası", "Kitaplık"): ("youth", "bookcases"),
    ("Genç Odası", "Dolap"): ("youth", "youth-sets"),
    ("Genç Odası", "Karyola"): ("youth", "youth-beds"),
    # --- lighting / rugs / accessories -------------------------------------
    ("Yer Aydınlatması", "Lambader"): ("lighting", "floor-lamps"),
    ("Masaüstü Aydınlatması", "Abajur"): ("lighting", "table-lamps"),
    ("Tavan Aydınlatması", "Sarkıt"): ("lighting", "chandeliers"),
    ("Lighting", "Chandelier"): ("lighting", "chandeliers"),
    ("Lighting", "Lamp Stand"): ("lighting", "floor-lamps"),
    ("Lighting", "Lampshade"): ("lighting", "table-lamps"),
    ("Carpet", "Carpet"): ("rugs", "modern"),
    ("Halı", "Makine Halısı"): ("rugs", "modern"),
    ("Dekoratif", "Dekoratif Obje"): ("accessories", "objects"),
    ("Dekoratif", "Dekoratif Tabak ve Kase"): ("accessories", "plates"),
    ("Dekoratif", "Dekoratif Kutu"): ("accessories", "objects"),
    ("Dekoratif", "Tablo"): ("accessories", "wall-art"),
    ("Dekoratif", "Çerçeve"): ("accessories", "wall-art"),
}

# =====================================================================
# 3. breadcrumb fallback — Enza's own taxonomy, first segment
# =====================================================================
BC = {
    "ev tekstili": "textile", "yatak odasi": "bedroom", "yemek odasi": "dining",
    "koltuklar": "soft", "tamamlayici mobilya": "extra", "genc odasi": "youth",
    "yatak": "mattress", "hali": "rugs", "aydinlatma": "lighting",
    "dekoratif urunler": "accessories", "aksesuar": "accessories",
}


# Source categories that must NEVER be auto-placed, even when a breadcrumb
# would match. `Pet Yatak` is a pet bed: its breadcrumb starts with `Yatak`,
# which would silently file it under human mattresses.
BLOCK = {"Pet Yatak"}


def fold(s):
    """Turkish-insensitive key for breadcrumb matching."""
    s = html.unescape(html.unescape(s or "")).lower()
    for a, b in [("ı", "i"), ("İ", "i"), ("ş", "s"), ("ğ", "g"),
                 ("ü", "u"), ("ö", "o"), ("ç", "c"), ("̇", "")]:
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s).strip()


def main():
    norm = lambda s: re.sub(r"\D", "", str(s or "")).lstrip("0")
    rows = list(csv.DictReader(open(os.path.join(REPO, "datasets", "COMBINED-MASTER.csv"), encoding="utf-8")))
    src = open(os.path.join(REPO, "src", "data", "products.ts"), encoding="utf-8").read()
    live = {re.search(r'sku:\s*"([^"]+)"', p).group(1).strip().lstrip("0")
            for p in re.split(r"(?=\n  \{\n)", src) if re.search(r'sku:\s*"([^"]+)"', p)}

    resolved, unresolved = {}, []
    how = Counter()
    pair_decisions = defaultdict(Counter)

    for r in rows:
        k = norm(r["Article"])
        if not k or k in live:
            continue
        c = (r.get("Category") or "").strip()
        s = (r.get("Subcategory") or "").strip()
        target = None

        if c in BLOCK:
            target = None
        elif (c, s) in SUB:
            target = SUB[(c, s)]; how["exact (category, subcategory) rule"] += 1
        elif c in CAT:
            target = (CAT[c], None); how["category rule"] += 1
        elif c not in BLOCK:
            seg = fold((r.get("Breadcrumb") or "").split(">")[0])
            if seg in BC:
                target = (BC[seg], None); how["breadcrumb fallback"] += 1

        if target:
            resolved[k] = target
            pair_decisions[(c or None, s or None)][target[0]] += 1
        else:
            unresolved.append((k, c, s, (r.get("Breadcrumb") or "")[:40]))
            how["UNRESOLVED"] += 1

    total = len(resolved) + len(unresolved)
    print("=" * 70)
    print("CATEGORY MAPPING")
    print("=" * 70)
    print(f"  products considered : {total}")
    for k, v in how.most_common():
        print(f"    {k:<36}{v:>6}  ({v * 100 // total}%)")
    print()
    print("  resolved by target category:")
    for k, v in Counter(t[0] for t in resolved.values()).most_common():
        print(f"    {k:<14}{v:>6}")
    sub_n = sum(1 for t in resolved.values() if t[1])
    print(f"\n  with a subcategory too : {sub_n}")

    if unresolved:
        print(f"\n  UNRESOLVED ({len(unresolved)}) — left as NULL, not forced:")
        for k, v in Counter((u[1] or "∅", u[2] or "∅") for u in unresolved).most_common(10):
            print(f"    {k[0][:28]:<30}{k[1][:24]:<26}{v}")

    if not APPLY:
        print("\n  dry run — pass --apply to write to staging")
        return

    # ---- apply to staging.products ----------------------------------
    print("\n  applying …")
    items = list(resolved.items())
    for i in range(0, len(items), 400):
        batch = items[i:i + 400]
        vals = ",".join(
            f"({lit(sku)},{lit(t[0])},{lit(t[1])})" for sku, t in batch)
        sql(f"""update staging.products p
                set category_id = c.id,
                    subcategory_slugs = case when v.sub is null then '{{}}'::text[]
                                             else array[v.sub] end,
                    updated_at = now()
                from (values {vals}) as v(sku, cat, sub)
                join staging.product_categories c
                  on c.slug = v.cat and c.parent_id is null
                where p.sku = v.sku and p.origin = 'MASTER_NEW';""")
        print(f"      {min(i + 400, len(items))}/{len(items)}")

    # ---- record the decisions in category_map -------------------------
    print("  recording decisions in category_map …")
    sql("update staging.category_map set target_slug = null, target_sub_slug = null, note = null;")
    upd = []
    for (c, s), counts in pair_decisions.items():
        win, n = counts.most_common(1)[0]
        note = None
        if len(counts) > 1:
            note = "split by breadcrumb: " + ", ".join(f"{k}={v}" for k, v in counts.most_common())
        sub = SUB.get((c or "", s or ""), (None, None))[1]
        upd.append((c, s, win, sub, note))
    for i in range(0, len(upd), 200):
        for c, s, win, sub, note in upd[i:i + 200]:
            sql(f"""update staging.category_map
                    set target_slug={lit(win)}, target_sub_slug={lit(sub)},
                        decided_by='0003_map_categories', decided_at=now(), note={lit(note)}
                    where source_category is not distinct from {lit(c)}
                      and source_subcategory is not distinct from {lit(s)};""")
    print("      done")


if __name__ == "__main__":
    main()
