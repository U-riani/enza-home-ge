# -*- coding: utf-8 -*-
"""
Publishes a pricing version from the official Georgian price file.

SOURCE — the only one permitted:
    (Enza Stock) 03.09.2026.xlsx, sheet "(03.09.2026) Enza Stock"
    არტიკული            → sku
    ფასდაკლებული ფასი   → price          (the customer-facing figure)
    საწყისი ღირებულება  → old_price      (the struck-through figure)

NEVER used: the Shipment sheets, `საბითუმო ფასი` from the live-stock file,
any Turkish or converted figure, and the legacy prices still sitting in
src/data/products.ts. The file's own `%` column is ignored too — it disagreed
with its own figures on 45 rows, so the discount is recomputed by the database.

A row is skipped, never guessed, when its SKU is not in the catalogue. A row
whose discounted price is not below its original is BLOCKED: the database
rejects it anyway, and article 1420430 is exactly that case.

    SUPABASE_ACCESS_TOKEN=... python3 supabase/checks/0003_publish_prices.py \
        [--schema staging|public] [--apply] [--activate]

Without --apply it is a dry run. Without --activate the version is written but
left SUPERSEDED, so publishing and going live stay two separate decisions.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

import openpyxl

REF = os.environ.get("SUPABASE_PROJECT_REF", "oewhykebzkeilkvlifhi")
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
XLSX = os.path.join(os.path.dirname(REPO), "enza home", "(Enza Stock) 03.09.2026.xlsx")

SCHEMA = "staging"
if "--schema" in sys.argv:
    SCHEMA = sys.argv[sys.argv.index("--schema") + 1]
APPLY = "--apply" in sys.argv
ACTIVATE = "--activate" in sys.argv

if not TOKEN:
    sys.exit("SUPABASE_ACCESS_TOKEN is not set")
if SCHEMA not in ("staging", "public"):
    sys.exit("--schema must be staging or public")


def sql(q):
    for attempt in range(5):
        req = urllib.request.Request(
            f"https://api.supabase.com/v1/projects/{REF}/database/query",
            data=json.dumps({"query": q}).encode(),
            headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"},
            method="POST")
        try:
            return json.loads(urllib.request.urlopen(req, timeout=180).read().decode())
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 4:
                time.sleep(25 * (attempt + 1))
                continue
            raise RuntimeError(f"{e.code}: {e.read(600).decode('utf-8', 'ignore')}")


lit = lambda v: "NULL" if v in (None, "") else "'" + str(v).replace("'", "''") + "'"
norm = lambda s: re.sub(r"\D", "", str(s or "")).lstrip("0")


def money(v):
    try:
        f = float(str(v).replace(",", "."))
        return f if f == f and f > 0 else None
    except Exception:
        return None


def main():
    # ---------------- read the official file -------------------------
    wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
    ws = wb.worksheets[0]                       # main sheet ONLY — never Shipment
    rows = list(ws.iter_rows(values_only=True))
    wb.close()
    hdr = [str(h).strip() if h else "" for h in rows[0]]
    iA, iN, iO = (hdr.index("არტიკული"),
                  hdr.index("ფასდაკლებული ფასი"),
                  hdr.index("საწყისი ღირებულება"))

    print("=" * 70)
    print(f"PRICE PUBLISH → {SCHEMA}")
    print("=" * 70)
    print(f"  file  : {os.path.basename(XLSX)}")
    print(f"  sheet : {ws.title.strip()!r}  ({len(rows) - 1} data rows)")

    # ---------------- catalogue to match against ---------------------
    cat = {r["sku"]: r["id"] for r in sql(
        f"select id, sku from {SCHEMA}.products;")}
    print(f"  catalogue products in {SCHEMA}: {len(cat)}")

    parsed, skipped, blocked, dupes = [], [], [], []
    seen = set()
    for n, r in enumerate(rows[1:], start=2):
        if not any(x is not None for x in r):
            continue
        sku = norm(r[iA])
        if not sku:
            skipped.append((n, "", "no article")); continue
        if sku not in cat:
            skipped.append((n, sku, "not in catalogue")); continue
        if sku in seen:
            dupes.append((n, sku)); continue
        p, o = money(r[iN]), money(r[iO])
        if p is None:
            skipped.append((n, sku, "no usable price")); continue
        if o is not None and o <= p:
            # not a promotion. If old == price it is simply not on offer and
            # old_price becomes NULL; if old < price the row is contradictory
            # and is blocked rather than silently "fixed".
            if o < p:
                blocked.append((n, sku, f"ფასდაკლებული {p:g} > საწყისი {o:g}"))
                continue
            o = None
        seen.add(sku)
        parsed.append({"sku": sku, "product_id": cat[sku], "price": p,
                       "old_price": o, "row": n})

    tot = len(rows) - 1
    print(f"\n  parsed          {len(parsed)}")
    print(f"  skipped         {len(skipped)}")
    print(f"  blocked         {len(blocked)}")
    print(f"  duplicate SKU   {len(dupes)}")
    by_reason = {}
    for _, _, why in skipped:
        by_reason[why] = by_reason.get(why, 0) + 1
    for k, v in sorted(by_reason.items(), key=lambda x: -x[1]):
        print(f"    {k:<22}{v}")
    if blocked:
        print("\n  BLOCKED rows (contradictory, never published):")
        for n, sku, why in blocked:
            print(f"    row {n:<5} {sku:<10} {why}")

    on_offer = sum(1 for p in parsed if p["old_price"])
    print(f"\n  priced products : {len(parsed)}")
    print(f"  of which on offer: {on_offer}")
    print(f"  coverage of {SCHEMA}.products: {len(parsed) * 100 // max(1, len(cat))}%")

    if not APPLY:
        print("\n  dry run — pass --apply to write a version")
        return

    # ---------------- write the version ------------------------------
    note = "official Georgian price file; main sheet only; no fallback of any kind"
    v = sql(f"""insert into {SCHEMA}.price_versions
                 (file_name, mode, status, published_by,
                  rows_in_file, rows_published, rows_skipped, rows_blocked, note)
                values ({lit(os.path.basename(XLSX))}, 'full', 'SUPERSEDED',
                        'owner-approved-migration', {tot}, {len(parsed)},
                        {len(skipped)}, {len(blocked)}, {lit(note)})
                returning id;""")[0]["id"]
    print(f"\n  version created : {v}  (status SUPERSEDED)")

    for i in range(0, len(parsed), 400):
        batch = parsed[i:i + 400]
        vals = ",".join(
            f"('{v}'::uuid,'{p['product_id']}'::uuid,{lit(p['sku'])},{p['price']:.2f},"
            f"{'NULL' if p['old_price'] is None else format(p['old_price'], '.2f')},'GEL',{p['row']})"
            for p in batch)
        sql(f"""insert into {SCHEMA}.product_prices
                 (version_id, product_id, sku, price, old_price, currency, source_row)
                values {vals};""")
        print(f"      {min(i + 400, len(parsed))}/{len(parsed)}")

    if ACTIVATE:
        if SCHEMA == "public":
            sql(f"select public.activate_price_version('{v}'::uuid, 'owner-approved-migration');")
        else:
            sql(f"""update staging.price_versions set status='SUPERSEDED' where status='ACTIVE';
                    update staging.price_versions set status='ACTIVE' where id='{v}'::uuid;""")
        print(f"  version ACTIVATED")
    else:
        print("  left SUPERSEDED — pass --activate to make it live")

    # ---------------- verify ------------------------------------------
    r = sql(f"""select count(*) priced,
                       count(*) filter (where discount_percent is not null) on_offer,
                       min(price) lo, max(price) hi
                from {SCHEMA}.v_active_prices;""")[0]
    print(f"\n  {SCHEMA}.v_active_prices: {r['priced']} priced, {r['on_offer']} on offer")
    if r["priced"]:
        print(f"    price range {r['lo']} – {r['hi']} GEL")


if __name__ == "__main__":
    main()
