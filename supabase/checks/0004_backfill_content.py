# -*- coding: utf-8 -*-
"""
Backfills the content that 0001 had no home for, straight from the file that
still serves it today: src/data/products.ts.

Covers the 600 live products' features, colours, dimensions, specs and video.
Products that arrived from the master keep the dimension attributes the 0002
seed already wrote; this run never touches them.

Nothing is invented. A field absent from products.ts stays absent here.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0004_backfill_content.py [--apply]
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
APPLY = "--apply" in sys.argv
if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(q):
    for attempt in range(5):
        req = urllib.request.Request(
            f"https://api.supabase.com/v1/projects/{REF}/database/query",
            data=json.dumps({"query": q}).encode(),
            headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"},
            method="POST")
        try:
            return json.loads(urllib.request.urlopen(req, timeout=240).read().decode())
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 4:
                time.sleep(25 * (attempt + 1)); continue
            raise RuntimeError(f"{e.code}: {e.read(700).decode('utf-8','ignore')}")


lit = lambda v: "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"


def arr(items):
    """Postgres text[] literal."""
    if not items:
        return "'{}'::text[]"
    inner = ",".join('"' + str(i).replace("\\", "\\\\").replace('"', '\\"') + '"' for i in items)
    return "'{" + inner.replace("'", "''") + "}'::text[]"


# Georgian dimension labels, matching the keys the product page already renders
DIM_LABEL = {
    "height": "სიმაღლე", "width": "სიგანე", "depth": "სიღრმე", "weight": "წონა",
    "legHeight": "ფეხის სიმაღლე", "seatSize": "დაჯდომის ზომა",
    "packageSize": "შეფუთვის ზომა", "size": "ზომა",
}


def parse_products():
    src = open(os.path.join(REPO, "src", "data", "products.ts"), encoding="utf-8").read()
    out = []
    for part in re.split(r"(?=\n  \{\n)", src):
        m = re.search(r'sku:\s*"([^"]+)"', part)
        i = re.search(r'\bid:\s*"([^"]+)"', part)
        if not (m and i):
            continue
        rec = {"sku": m.group(1).strip(), "slug": i.group(1)}

        v = re.search(r'video:\s*"([^"]+)"', part)
        rec["video"] = v.group(1) if v else None

        fm = re.search(r"features:\s*\[([^\]]*)\]", part, re.S)
        rec["features"] = re.findall(r'"((?:[^"\\]|\\.)*)"', fm.group(1)) if fm else []

        cm = re.search(r"colors:\s*\[(.*?)\]\s*,\s*\n\s*dimensions:", part, re.S)
        rec["colors"] = []
        if cm:
            for cn, hx in re.findall(r'\{\s*"name":\s*"([^"]*)",\s*"hex":\s*"([^"]*)"\s*\}', cm.group(1)):
                rec["colors"].append((cn, hx))

        dm = re.search(r"dimensions:\s*(\{.*?\})\s*,\s*\n\s*specs:", part, re.S)
        rec["dimensions"] = []
        if dm:
            body = dm.group(1)
            for k, val in re.findall(r'"(\w+)":\s*"((?:[^"\\]|\\.)*)"', body):
                if k in DIM_LABEL:
                    rec["dimensions"].append((DIM_LABEL[k], val))
            ex = re.search(r'"extra":\s*\[(.*?)\]\s*\}', body, re.S)
            if ex:
                for a, b in re.findall(r'\[\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"\s*\]', ex.group(1)):
                    rec["dimensions"].append((a, b))

        sm = re.search(r"specs:\s*\[(.*?)\]\s*as\s*\[string,\s*string\]\[\]", part, re.S)
        rec["specs"] = []
        if sm:
            for a, b in re.findall(r'\[\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"\s*\]', sm.group(1)):
                rec["specs"].append((a, b))
        out.append(rec)
    return out


def main():
    prods = parse_products()
    ids = {r["sku"]: r["id"] for r in sql("select id, sku from public.products;")}
    print("=" * 66)
    print("BACKFILL catalogue content  (src/data/products.ts → Supabase)")
    print("=" * 66)
    print(f"  parsed from products.ts : {len(prods)}")
    matched = [p for p in prods if p["sku"] in ids]
    print(f"  matched in the database : {len(matched)}")
    print(f"  with features           : {sum(1 for p in matched if p['features'])}")
    print(f"  with colours            : {sum(1 for p in matched if p['colors'])}")
    print(f"  with dimensions         : {sum(1 for p in matched if p['dimensions'])}")
    print(f"  with specs              : {sum(1 for p in matched if p['specs'])}")
    print(f"  with video              : {sum(1 for p in matched if p['video'])}")
    bad = [c for p in matched for c in p["colors"] if not re.fullmatch(r"#[0-9a-fA-F]{6}", c[1])]
    print(f"  colours failing the hex CHECK : {len(bad)}")

    if not APPLY:
        print("\n  dry run — pass --apply to write")
        return

    # ---- video + features ------------------------------------------
    print("\n  [1/3] video + features")
    rows = [p for p in matched if p["video"] or p["features"]]
    for i in range(0, len(rows), 300):
        vals = ",".join(
            f"({lit(p['sku'])},{lit(p['video'])},{arr(p['features'])})" for p in rows[i:i + 300])
        sql(f"""update public.products p
                set video_url = v.vid, features_ka = v.feat, updated_at = now()
                from (values {vals}) as v(sku, vid, feat)
                where p.sku = v.sku;""")
    print(f"        {len(rows)} products")

    # ---- colours ----------------------------------------------------
    print("  [2/3] colours")
    sql("""delete from public.product_colors c
           using public.products p
           where p.id = c.product_id and p.sku in (
             select sku from public.products);""")
    crows = [(p["sku"], n, h, k) for p in matched for k, (n, h) in enumerate(p["colors"])
             if re.fullmatch(r"#[0-9a-fA-F]{6}", h)]
    for i in range(0, len(crows), 400):
        vals = ",".join(f"({lit(s)},{lit(n)},{lit(h)},{k})" for s, n, h, k in crows[i:i + 400])
        sql(f"""insert into public.product_colors (product_id, name_ka, hex, sort_order)
                select p.id, v.n, v.h, v.so
                from (values {vals}) as v(sku, n, h, so)
                join public.products p on p.sku = v.sku
                on conflict (product_id, name_ka) do nothing;""")
    print(f"        {len(crows)} colour rows")

    # ---- dimensions + specs -----------------------------------------
    print("  [3/3] dimensions + specs")
    arows = []
    for p in matched:
        for k, (key, val) in enumerate(p["dimensions"]):
            arows.append((p["sku"], "dimension", key, val, k))
        for k, (key, val) in enumerate(p["specs"]):
            arows.append((p["sku"], "spec", key, val, k))
    # drop any previous attribute rows for these 600 only
    sql("""delete from public.product_attributes a
           using public.products p, staging.products s
           where a.product_id = p.id and s.id = p.id and s.origin = 'LIVE_600';""")
    done = 0
    for i in range(0, len(arows), 400):
        batch = arows[i:i + 400]
        vals = ",".join(
            f"({lit(s)},{lit(g)},{lit(k)},{lit(v)},{o})" for s, g, k, v, o in batch)
        sql(f"""insert into public.product_attributes
                  (product_id, group_name, key_ka, value_ka, sort_order)
                select p.id, v.grp::public.product_attribute_group, v.k, v.val, v.so
                from (values {vals}) as v(sku, grp, k, val, so)
                join public.products p on p.sku = v.sku
                on conflict (product_id, group_name, key_ka) do nothing;""")
        done += len(batch)
    print(f"        {done} attribute rows")

    # ---- verify ------------------------------------------------------
    print("\n  verifying")
    r = sql("""select
        count(*) filter (where video_url is not null) video,
        count(*) filter (where cardinality(features_ka) > 0) features
        from public.products;""")[0]
    print(f"    products with video     {r['video']}")
    print(f"    products with features  {r['features']}")
    r = sql("select count(distinct product_id) n, count(*) rows from public.product_colors;")[0]
    print(f"    products with colours   {r['n']}  ({r['rows']} rows)")
    r = sql("""select group_name, count(distinct product_id) n, count(*) rows
               from public.product_attributes group by 1 order by 1;""")
    for x in r:
        print(f"    {x['group_name']:<12} {x['n']} products, {x['rows']} rows")


if __name__ == "__main__":
    main()
