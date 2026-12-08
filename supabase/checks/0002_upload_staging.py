# -*- coding: utf-8 -*-
"""
Uploads the staging seed through the Supabase Management API.

`load_staging.sql` uses psql's \\copy, which needs a direct database
connection. This does the same work over the Management API's SQL endpoint
instead, in batches, so no database password is required.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0002_upload_staging.py

Idempotent: truncates the staging schema first.
"""
import csv
import json
import os
import sys
import time
import urllib.error
import urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SEED = os.path.join(REPO, "supabase", "seed")
BATCH = 400

if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")


def sql(query, retries=3):
    body = json.dumps({"query": query}).encode()
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{REF}/database/query",
        data=body,
        headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"},
        method="POST",
    )
    last = None
    for attempt in range(retries):
        try:
            return json.loads(urllib.request.urlopen(req, timeout=180).read().decode())
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}: {e.read(900).decode('utf-8', 'ignore')}"
            if e.code < 500:
                break
        except Exception as e:                      # transient network
            last = f"{type(e).__name__}: {e}"
        time.sleep(2 * (attempt + 1))
    raise RuntimeError(last)


def lit(v):
    """Postgres string literal, or NULL for an empty value."""
    if v is None or v == "":
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


def boolean(v):
    return "true" if str(v).strip().lower() == "true" else "false"


def intval(v, default="0"):
    try:
        return str(int(float(str(v).strip())))
    except Exception:
        return default


def rows(name):
    with open(os.path.join(SEED, name), encoding="utf-8") as f:
        return list(csv.DictReader(f))


def chunks(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def main():
    t0 = time.time()
    print("=" * 66)
    print(f"UPLOAD staging seed → {REF}")
    print("=" * 66)

    print("\n[1/6] truncating staging …")
    sql("""truncate staging.product_attributes, staging.product_images,
                    staging.products, staging.category_map,
                    staging.product_categories restart identity cascade;""")
    print("      done")

    # ---- categories: parents first, then children --------------------
    cats = rows("product_categories.csv")
    tops = [c for c in cats if not c["parent_slug"]]
    subs = [c for c in cats if c["parent_slug"]]
    print(f"\n[2/6] categories — {len(tops)} top-level, {len(subs)} subcategories")
    vals = ",".join(
        f"(NULL,{lit(c['slug'])},{lit(c['label_ka'])},{intval(c['sort_order'])})" for c in tops)
    sql(f"insert into staging.product_categories (parent_id,slug,label_ka,sort_order) values {vals};")
    vals = ",".join(
        f"({lit(c['parent_slug'])},{lit(c['slug'])},{lit(c['label_ka'])},{intval(c['sort_order'])})"
        for c in subs)
    sql(f"""insert into staging.product_categories (parent_id,slug,label_ka,sort_order)
            select p.id, v.slug, v.label, v.so
            from (values {vals}) as v(parent_slug,slug,label,so)
            join staging.product_categories p
              on p.slug = v.parent_slug and p.parent_id is null;""")
    print("      done")

    # ---- products -----------------------------------------------------
    prods = rows("products.csv")
    print(f"\n[3/6] products — {len(prods)} rows in batches of {BATCH}")
    done = 0
    for b in chunks(prods, BATCH):
        vals = ",".join(
            "(" + ",".join([
                lit(p["slug"]), lit(p["sku"]), lit(p["apex_product_code"]),
                lit(p["name_ka"]), lit(p["subtitle_ka"]), lit(p["description_ka"]),
                lit(p["brand"]), lit(p["collection"]), lit(p["colour_ka"]),
                lit(p["category_slug"]),
                lit(p["subcategory_slugs"]),
                boolean(p["is_visible"]), boolean(p["is_active"]),
                boolean(p["is_new"]), boolean(p["is_featured"]),
                lit(p["badge_ka"]), lit(p["source_name"]), boolean(p["discontinued"]),
                lit(p["source_category"]), lit(p["source_subcategory"]), lit(p["origin"]),
            ]) + ")" for p in b)
        sql(f"""insert into staging.products
                (slug,sku,apex_product_code,name_ka,subtitle_ka,description_ka,
                 brand,collection,colour_ka,category_id,subcategory_slugs,
                 is_visible,is_active,is_new,is_featured,badge_ka,source_name,
                 discontinued,source_category,source_subcategory,origin)
                select v.slug,v.sku,v.apex,v.name,v.subtitle,v.descr,
                       v.brand,v.coll,v.colour,
                       c.id,
                       v.subcats::text[],
                       v.vis,v.act,v.isnew,v.feat,v.badge,v.srcname,
                       v.disc,v.scat,v.ssub,v.origin
                from (values {vals}) as v(slug,sku,apex,name,subtitle,descr,brand,coll,
                                          colour,catslug,subcats,vis,act,isnew,feat,badge,
                                          srcname,disc,scat,ssub,origin)
                left join staging.product_categories c
                  on c.slug = v.catslug and c.parent_id is null;""")
        done += len(b)
        print(f"      {done}/{len(prods)}")

    # ---- images -------------------------------------------------------
    imgs = rows("product_images.csv")
    print(f"\n[4/6] images — {len(imgs)} rows")
    done = 0
    for b in chunks(imgs, BATCH):
        vals = ",".join(
            f"({lit(i['product_slug'])},{lit(i['url'])},{intval(i['sort_order'])},"
            f"{boolean(i['is_primary'])},{lit(i['source'])})" for i in b)
        sql(f"""insert into staging.product_images (product_id,url,sort_order,is_primary,source)
                select p.id, v.url, v.so, v.prim, v.src
                from (values {vals}) as v(pslug,url,so,prim,src)
                join staging.products p on p.slug = v.pslug;""")
        done += len(b)
        if done % (BATCH * 5) == 0 or done == len(imgs):
            print(f"      {done}/{len(imgs)}")

    # ---- attributes ---------------------------------------------------
    attrs = rows("product_attributes.csv")
    print(f"\n[5/6] attributes — {len(attrs)} rows")
    done = 0
    for b in chunks(attrs, BATCH):
        vals = ",".join(
            f"({lit(a['product_slug'])},{lit(a['group_name'])},{lit(a['key_ka'])},"
            f"{lit(a['value_ka'])},{intval(a['sort_order'])})" for a in b)
        sql(f"""insert into staging.product_attributes
                  (product_id,group_name,key_ka,value_ka,sort_order)
                select p.id, v.grp::public.product_attribute_group, v.k, v.val, v.so
                from (values {vals}) as v(pslug,grp,k,val,so)
                join staging.products p on p.slug = v.pslug;""")
        done += len(b)
        if done % (BATCH * 5) == 0 or done == len(attrs):
            print(f"      {done}/{len(attrs)}")

    # ---- category map -------------------------------------------------
    cmap = rows("category_map.csv")
    print(f"\n[6/6] category_map — {len(cmap)} undecided rows")
    vals = ",".join(
        f"({lit(m['source_category'])},{lit(m['source_subcategory'])},"
        f"{lit(m['target_slug'])},{lit(m['target_sub_slug'])},{intval(m['product_count'])})"
        for m in cmap)
    sql(f"""insert into staging.category_map
            (source_category,source_subcategory,target_slug,target_sub_slug,product_count)
            values {vals};""")
    print("      done")

    print(f"\nuploaded in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
