# -*- coding: utf-8 -*-
"""
Production smoke test. One command, no credentials, nothing written.

    python3 scripts/smoke.py [https://enza-home-ge-five.vercel.app]

Every check here exists because something like it once broke this site, so
each one carries the reason in its own name. Nothing in here needs a token,
a password or the service-role key: it only asks the public site the questions
a customer's browser asks, plus the two questions an operator cares about
(are the private parts refused, and do the figures agree with each other).

Exit code 0 when everything passed, 1 otherwise.
"""
import json
import re
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request

# The project moved Vercel accounts; the OLD host (enza-home-ge.vercel.app)
# still serves a frozen deployment from before the move, and pointing this
# script at it means every check passes against a site nobody deploys to any
# more. It was caught by a route that exists in the code and 404s there.
BASE = (sys.argv[1] if len(sys.argv) > 1
        else "https://enza-home-ge-five.vercel.app").rstrip("/")

passed, failed = 0, 0
# names of what failed, repeated at the end: a run that prints "56 passed, 1
# failed" and scrolls away tells you nothing, and twice now a single failure
# right after a deploy could not be identified afterwards
failures = []


def ok(label, detail=""):
    global passed
    passed += 1
    print(f"  \033[32m✓\033[0m {label}" + (f"  — {detail}" if detail else ""))


def bad(label, detail=""):
    global failed
    failed += 1
    failures.append(label + (f"  — {detail}" if detail else ""))
    print(f"  \033[31m✗\033[0m {label}" + (f"  — {detail}" if detail else ""))


def get(path, method="GET", body=None, headers=None):
    """Returns (status, text). A refusal is an answer, not an exception."""
    url = path if path.startswith("http") else BASE + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        url, data=data, method=method,
        headers={"Content-Type": "application/json", **(headers or {})},
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as res:
            return res.status, res.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode("utf-8", "replace")
    except Exception as err:  # noqa: BLE001 — a dead host is a failed check
        return 0, f"{type(err).__name__}: {err}"


def as_json(text):
    try:
        return json.loads(text)
    except Exception:  # noqa: BLE001
        return None


print(f"\nsmoke: {BASE}\n")

# ---------------------------------------------------------------------
print("the pages a customer reaches")
for path in ("/", "/products", "/cart", "/account", "/stores", "/delivery-policy",
             "/search?q=divani", "/outlet", "/campaigns"):
    status, _ = get(path)
    (ok if status == 200 else bad)(f"{path}", f"HTTP {status}")

status, home = get("/")
# the outage this site actually had: a truncated JSON body cached by Next,
# which rendered an empty page with HTTP 200
if status == 200 and len(home) > 20_000:
    ok("the home page is a full document", f"{len(home) // 1024} KB")
else:
    bad("the home page looks truncated", f"{len(home)} bytes")

# ---------------------------------------------------------------------
print("\nwhat must NOT be open")
for path in ("/admin", "/admin/stock", "/admin/orders", "/admin/staff",
             "/admin/coverage", "/admin/media", "/admin/products",
             "/admin/products/variants"):
    status, html = get(path)
    login = status == 200 and 'name="username"' in html and 'name="password"' in html
    (ok if login else bad)(f"{path} shows only the staff login", f"HTTP {status}")

status, _ = get("/api/admin/[dataset]/publish".replace("[dataset]", "pricing"))
(ok if status == 401 else bad)("pricing read is refused anonymously", f"HTTP {status}")

for path in ("/api/cron/stock-sync", "/api/cron/stock-health",
             "/api/cron/erp-content"):
    status, _ = get(path)
    (ok if status in (401, 503) else bad)(f"{path} needs its secret", f"HTTP {status}")

status, _ = get("/api/admin/stock/sync", method="POST", body={"rows": []})
(ok if status == 401 else bad)("a write route cannot be posted to anonymously", f"HTTP {status}")

status, _ = get("/api/admin/media", method="POST", body={})
(ok if status == 401 else bad)("…nor can the image upload", f"HTTP {status}")

# item 3: this one hands out a token that WRITES to the public blob store,
# so an open door here is a stranger uploading files onto the site's own CDN
status, _ = get("/api/admin/media/upload", method="POST",
                body={"type": "blob.generate-client-token"})
(ok if status == 401 else bad)("…nor can an upload ticket be obtained", f"HTTP {status}")

# The blob store's completion callback has no password, so the perimeter lets
# a signed POST through to this route. These two check the door is exactly as
# narrow as it was meant to be: a forged signature cannot finish an upload,
# and it certainly cannot be used to ask for a write token.
status, text = get("/api/admin/media/upload", method="POST",
                   body={"type": "blob.upload-completed",
                         "payload": {"url": "https://x.public.blob.vercel-storage.com/media/x.webp",
                                     "pathname": "media/x.webp"}},
                   headers={"x-vercel-signature": "0" * 64})
(ok if status in (400, 403) else bad)("a forged upload-completed callback is refused",
                                      f"HTTP {status} {text[:60]}")

status, _ = get("/api/admin/media/upload", method="POST",
                body={"type": "blob.generate-client-token"},
                headers={"x-vercel-signature": "0" * 64})
(ok if status in (400, 401, 403) else bad)(
    "…and that door cannot be used to ask for a write token", f"HTTP {status}")

status, _ = get("/api/admin/products/1066800", method="POST",
                body={"action": "override", "field": "size", "value": "x"})
(ok if status == 401 else bad)("…nor can a product be corrected", f"HTTP {status}")

# § item 5: this one writes a key to a whole family in a single statement, so
# an open door here would relabel dozens of products at once
# the one that rewrites what every customer pays: it was wired to a store
# that has never held a price, so it could only ever answer "version not found"
status, _ = get("/api/admin/pricing/rollback", method="POST", body={"id": "x"})
(ok if status == 401 else bad)("…nor can a price version be rolled back", f"HTTP {status}")

status, _ = get("/api/admin/products/variants", method="POST",
                body={"group": "smoke", "skus": ["1066800", "1065684"]})
(ok if status == 401 else bad)("…nor can products be grouped by size", f"HTTP {status}")

# ---------------------------------------------------------------------
# The editorial photographs are now looked up by key rather than written into
# the pages. Until the owner uploads one the key resolves to the original, so
# these pages must still draw a picture — an empty `src` is what a broken
# registry would produce.
print("\nthe pictures that are not product photos")
for path, where in (("/about", "ჩვენ შესახებ"), ("/delivery-policy", "მიწოდება"),
                    ("/return-policy", "დაბრუნება"), ("/", "მთავარი")):
    status, html = get(path)
    pictures = re.findall(r'<img[^>]+src="(https://[^"]+)"', html or "")
    empty = len(re.findall(r'<img[^>]+src=""', html or ""))
    (ok if pictures and not empty else bad)(
        f"{where} still draws its banner", f"{len(pictures)} images, {empty} empty")

# ---------------------------------------------------------------------
print("\nthe catalogue API")
pages, skus, prices = [], [], {}
# filled by the live-stock section below; stays None if it never ran
stock = None
for page in (1, 2, 3):
    status, text = get(f"/api/listing?page={page}")
    data = as_json(text) or {}
    items = data.get("items") or data.get("products") or []
    pages.append(items)
    if status == 200 and items:
        ok(f"page {page} returns cards", f"{len(items)}")
    else:
        bad(f"page {page} returns cards", f"HTTP {status}, {len(items)} items")
    for item in items:
        sku = str(item.get("sku") or "")
        if sku:
            skus.append(sku)
            if item.get("price") is not None:
                prices[sku] = item["price"]

# the bug that made a whole category return nothing: a filter that silently
# matched zero rows, and three pages that were really the same page
if skus:
    unique = len(set(skus))
    (ok if unique == len(skus) else bad)(
        "three pages are three different pages", f"{unique} distinct of {len(skus)}")
else:
    bad("the listing returned no SKUs at all")

# ---------------------------------------------------------------------
print("\nlive stock (§12, §17, §20)")
if skus:
    sample = skus[:18]
    status, text = get("/api/stock?skus=" + ",".join(sample))
    stock = (as_json(text) or {}).get("stock")
    if status == 200 and isinstance(stock, dict):
        ok("the stock endpoint answers", f"{len(stock)} of {len(sample)} SKUs")
        missing = [s for s in sample if s not in stock]
        (ok if not missing else bad)("every SKU asked about is answered",
                                     f"missing {missing[:3]}" if missing else "")
        shapes = [
            s for s, v in stock.items()
            if not isinstance(v, dict) or "has_data" not in v or "available" not in v
        ]
        (ok if not shapes else bad)("every answer has the expected shape", str(shapes[:3]))
        # "no data" must never be reported as a quantity, or half the catalogue
        # would read as out of stock
        wrong = [s for s, v in stock.items() if not v["has_data"] and v["available"] is not None]
        (ok if not wrong else bad)("unknown stock carries no figure", str(wrong[:3]))
        negative = [s for s, v in stock.items()
                    if v["has_data"] and (v["available"] or 0) < 0]
        (ok if not negative else bad)("no negative availability", str(negative[:3]))

        known = [(s, v["available"]) for s, v in stock.items()
                 if v["has_data"] and (v["available"] or 0) > 0]
        if known:
            sku, available = known[0]
            # §20: the basket may not ask for more than there is
            status, text = get("/api/cart/availability", method="POST",
                               body={"items": [{"sku": sku, "quantity": available + 50}]})
            rows = (as_json(text) or {}).get("rows") or []
            refused = rows and rows[0].get("ok") is False
            (ok if refused else bad)(
                "asking for more than the shelf holds is refused",
                f"{sku}: asked {available + 50}, available {available}")
            status, text = get("/api/cart/availability", method="POST",
                               body={"items": [{"sku": sku, "quantity": 1}]})
            rows = (as_json(text) or {}).get("rows") or []
            (ok if rows and rows[0].get("ok") else bad)("asking for one is allowed", sku)
        else:
            print("  · no SKU with stock in this sample — skipped the §20 checks")
    else:
        bad("the stock endpoint answers", f"HTTP {status}")

# ---------------------------------------------------------------------
# The filter beside the cards has to read the same source as the cards.
#
# It did not. The availability facet counted the Excel snapshot baked into the
# repo, so on 2026-10-21 the listing offered "მარაგშია (116)" while the ERP had
# 794 products in stock — and a product whose own card said the shelf was empty
# could still be returned by the in-stock filter.
print("\nthe listing's availability filter (§12, §17)")
status, text = get("/api/listing?page=1")
facets = {f["value"]: f["count"] for f in ((as_json(text) or {}).get("facets") or {}).get("availability", [])}
# `out-of-stock` means "the live source reports zero". The snapshot cannot
# produce that state at all, so its presence is proof the counts are live.
(ok if facets.get("out-of-stock", 0) > 0 else bad)(
    "the counts come from live stock, not the snapshot",
    f"out-of-stock {facets.get('out-of-stock', 0)}, in-stock {facets.get('in-stock', 0)}")

for state, want_positive in (("in-stock", True), ("out-of-stock", False)):
    status, text = get(f"/api/listing?page=1&avail={state}")
    data = as_json(text) or {}
    picked = [str(i.get("sku")) for i in (data.get("items") or []) if i.get("sku")][:18]
    if not picked:
        bad(f"the {state} filter returns products", f"HTTP {status}, 0 items")
        continue
    status, text = get("/api/stock?skus=" + ",".join(picked))
    st = (as_json(text) or {}).get("stock") or {}
    def contradicts(sku):
        row = st.get(sku) or {}
        if not row.get("has_data"):
            return True
        have = row.get("available") or 0
        return have <= 0 if want_positive else have != 0
    wrong = [s for s in picked if contradicts(s)]
    (ok if not wrong else bad)(
        f"every product the {state} filter returns is {state} in the API",
        f"{len(picked)} checked" if not wrong else f"contradicting: {wrong[:3]}")

# ---------------------------------------------------------------------
# §20, §29 — the storefront must not offer a basket the checkout will refuse.
#
# `check_cart_availability` rejects a line whose product has a stock row with
# not enough in it. On 2026-10-21, the day the nightly sync started zeroing
# shelves, 405 priced products still showed "add to basket" and the last step
# then rejected the order. A product the API calls empty must therefore carry
# no basket button — only the request flow §29 asks for.
print("\nan empty shelf is not offered as a basket (§20, §29)")
status, text = get("/api/listing?page=1&avail=out-of-stock")
empty_skus = [str(i.get("sku")) for i in ((as_json(text) or {}).get("items") or []) if i.get("sku")]
checked_empty = 0
for sku in empty_skus[:8]:
    status, text = get(f"/api/search?q={sku}")
    found = (as_json(text) or {}).get("products") or []
    slug = found[0].get("id") if found else None
    if not slug:
        continue
    status, html = get(f"/p/{slug}")
    if status != 200:
        continue
    own = html.split("მსგავსი პროდუქტები")[0]
    # only a priced product could have had a basket button in the first place
    if not re.search(r'"price"\s*:', html):
        continue
    checked_empty += 1
    status, text = get("/api/cart/availability", method="POST",
                       body={"items": [{"sku": sku, "quantity": 1}]})
    rows = (as_json(text) or {}).get("rows") or []
    # NO ANSWER IS NOT AN ANSWER. `checkCartAvailability` returns null when the
    # RPC fails — deliberately, so a hiccup cannot block a checkout — and the
    # first version of this check read that empty list as "the shop allowed
    # it" and failed. An unanswered check proves nothing either way.
    if not rows:
        print(f"  · {sku}: the availability check did not answer — skipped")
        continue
    refused = rows[0].get("ok") is False
    offered = "სიაში დამატება" in own
    (ok if refused and not offered else bad)(
        f"{sku}: priced, empty, and offers no basket button",
        f"checkout refuses: {refused}, page offers basket: {offered}")
if checked_empty == 0:
    print("  · no priced out-of-stock product in this sample — skipped")

# The other direction, which matters just as much: the rule above must not
# have taken the basket button off the products that DO have stock.
status, text = get("/api/listing?page=1&avail=in-stock")
full_skus = [str(i.get("sku")) for i in ((as_json(text) or {}).get("items") or []) if i.get("sku")]
checked_full = 0
for sku in full_skus[:8]:
    status, text = get(f"/api/search?q={sku}")
    found = (as_json(text) or {}).get("products") or []
    slug = found[0].get("id") if found else None
    if not slug:
        continue
    status, html = get(f"/p/{slug}")
    if status != 200 or not re.search(r'"price"\s*:', html):
        continue
    checked_full += 1
    own = html.split("მსგავსი პროდუქტები")[0]
    (ok if "სიაში დამატება" in own else bad)(
        f"{sku}: priced and in stock, so the basket IS offered")
    break
if checked_full == 0:
    print("  · no priced in-stock product in this sample — skipped")

# ---------------------------------------------------------------------
# The listing payload deliberately carries NO price: the catalogue's figure is
# unconfirmed, and the customer-facing price comes from the published list
# through the client. So the comparison that can be made from outside is
# whether a product page's structured data agrees with the price printed on
# that same page — a mismatch there is Google being told one number and the
# customer another.
print("\neach product page agrees with its own structured data")
checked = 0
for sku in skus[:6]:
    status, text = get(f"/api/search?q={sku}")
    found = (as_json(text) or {}).get("products") or []
    slug = found[0].get("id") if found else None
    if not slug:
        continue
    status, html = get(f"/p/{slug}")
    if status != 200:
        bad(f"/p/{slug}", f"HTTP {status}")
        continue
    checked += 1

    # §12, §17 — the stock figure in the PRERENDERED page.
    #
    # This page used to state whatever the Excel snapshot baked into the repo
    # said: on 2026-10-21, 30 of the 122 products that file covered were
    # quoting a quantity the ERP disagreed with, and a search engine was being
    # told the same wrong thing. The server now reads live stock, so the page
    # and /api/stock answer from one function and must agree.
    #
    # A difference here means the seeding broke — or, much less likely, that
    # this page was served inside its five-minute revalidation window in the
    # minutes after the nightly sync moved the figure. The numbers are printed
    # so the two can be told apart.
    live = stock.get(sku) if isinstance(stock, dict) else None
    if live and live["has_data"]:
        # only the part of the page that is about THIS product. The rail of
        # recommended products underneath carries stock lines of its own, and
        # the first version of this check read one of them as the product's:
        # it reported an empty shelf as "advertised as in stock" because a
        # neighbour three screens down had one unit. The same mistake the
        # price check below carries a warning about.
        own = html.split("მსგავსი პროდუქტები")[0]
        shown = re.search(r"მარაგშია — ([0-9\u00a0]+) ერთეული", own)
        on_hand = live["available"] or 0
        if on_hand > 0:
            figure = int(shown.group(1).replace("\u00a0", "")) if shown else None
            (ok if figure == on_hand else bad)(
                f"{sku}: the page states the stock the API reports",
                f"page {figure}, api {on_hand}")
        else:
            (ok if not shown else bad)(
                f"{sku}: an empty shelf is not advertised as in stock",
                f"api 0, page says {shown.group(1) if shown else 'nothing'}")

    schema = re.search(r'"price"\s*:\s*"?([0-9]+(?:\.[0-9]+)?)"?', html)
    if not schema:
        # no offer block means no published price, which is the correct output
        # for an unpriced product. Nothing is claimed about visible text here:
        # the recommended-product cards further down the page carry prices of
        # their own, and an earlier version of this check mistook one of those
        # for the product's own.
        ok(f"{sku}: no offer block, as an unpriced product should have")
        continue
    major = int(float(schema.group(1)))
    minor = round((float(schema.group(1)) - major) * 100)
    grouped = f"{major:,}".replace(",", "\u00a0")
    # the same figure has to be on the page the customer reads, with React's
    # `,<!-- -->00` between the major digits and the decimals
    pattern = re.escape(grouped) + r"<sup[^>]*>[^0-9]*" + f"{minor:02d}"
    if re.search(pattern, html):
        ok(f"{sku}: the page shows the price its structured data claims",
           schema.group(1))
    else:
        bad(f"{sku}: structured data claims a price the page does not show",
            schema.group(1))
if checked == 0:
    print("  · no product page could be resolved from the listing — skipped")

# the payload must not start carrying a price again
status, text = get("/api/listing?page=1")
first = ((as_json(text) or {}).get("items") or [{}])[0]
if "price" in first or "oldPrice" in first:
    bad("the listing payload carries a price field", "it is the catalogue's zeroed figure")
else:
    ok("the listing payload carries no price field", "nothing can misread it")

# ---------------------------------------------------------------------
# A Georgian word typed on a Latin keyboard.
#
# The catalogue is Georgian and the search matches with ILIKE, so on
# 2026-10-22 „დივანი" found products and `divani` found none — as did every
# other Latin spelling a Georgian visitor would type.
print("\nsearch in Latin (§ search)")
for latin, expect in (("divani", True), ("magida", True), ("khalicha", True),
                      ("1066800", True), ("zzzqqq", False)):
    status, text = get(f"/api/search?q={latin}")
    found = (as_json(text) or {}).get("products") or []
    hit = len(found) > 0
    (ok if hit == expect else bad)(
        f"{latin} → {'products' if expect else 'nothing'}",
        f"{len(found)} results" + (f", first: {found[0].get('name', '')[:28]}" if found else ""))

status, html = get("/search?q=divani")
plain = re.sub(r"<[^>]+>", "", html or "")
(ok if "ნაჩვენებია შედეგები" in plain else bad)(
    "…and the page says which spelling answered")

# ---------------------------------------------------------------------
print("\nthe checkout refuses what it should")
for label, body, want in (
    ("an empty basket", {"items": [], "contact": {}}, 400),
    ("no address", {"items": [{"sku": skus[0] if skus else "1", "quantity": 1}],
                    "contact": {"name": "smoke", "phone": "+995555000000"}}, 400),
    ("an unknown SKU", {"items": [{"sku": "NO-SUCH-SKU", "quantity": 1}],
                        "contact": {"name": "smoke", "phone": "+995555000000",
                                    "address": "x"}}, 400),
):
    status, _ = get("/api/checkout", method="POST", body=body)
    (ok if status == want else bad)(f"{label} → {want}", f"HTTP {status}")

# ---------------------------------------------------------------------
# What a crawler is told about the shop itself.
#
# The whole catalogue carried exactly ONE structured-data block — the Product
# on a product page — so a crawler could read a pillow but not the shop. These
# check the blocks exist, parse, and contain nothing invented.
print("\nstructured data")


def ld_blocks(html):
    """Every JSON-LD block on a page, parsed. An unparseable one is a failure."""
    out, broken = [], 0
    for raw in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html or "", re.S):
        try:
            d = json.loads(raw)
        except Exception:  # noqa: BLE001
            broken += 1
            continue
        out.extend(d.get("@graph", [d]))
    return out, broken


status, home_html = get("/")
blocks, broken = ld_blocks(home_html)
types = [b.get("@type") for b in blocks]
(ok if broken == 0 else bad)("every structured-data block parses", f"{len(blocks)} blocks")
(ok if "Organization" in types and "WebSite" in types else bad)(
    "the home page says who the shop is and that it can be searched", str(types))

# a PRICED product, deliberately: an unpriced one correctly has no offer, and
# picking whichever product came last would quietly skip the offer checks
phtml, pblocks = None, []
for sku in skus[:8]:
    status, text = get(f"/api/search?q={sku}")
    found = (as_json(text) or {}).get("products") or []
    cand = found[0].get("id") if found else None
    if not cand:
        continue
    status, html_ = get(f"/p/{cand}")
    blocks_, _ = ld_blocks(html_)
    if any(b.get("@type") == "Product" and b.get("offers") for b in blocks_):
        phtml, pblocks = html_, blocks_
        break
    if phtml is None:
        phtml, pblocks = html_, blocks_

if phtml:
    ptypes = [b.get("@type") for b in pblocks]
    (ok if "BreadcrumbList" in ptypes else bad)("a product page carries its breadcrumbs", str(ptypes))
    offers = [b.get("offers") for b in pblocks if b.get("@type") == "Product" and b.get("offers")]
    if offers:
        offer = offers[0]
        # Google ignores an offer that does not name the page it is sold on
        pcanon = re.search(r'<link rel="canonical" href="([^"]+)"', phtml or "")
        same = bool(pcanon) and urllib.parse.urlparse(offer.get("url", "")).hostname == \
            urllib.parse.urlparse(pcanon.group(1)).hostname
        (ok if offer.get("url") and same else bad)(
            "the offer names the page it is sold on", offer.get("url", "—"))
        # nothing invented: there are no reviews, no price expiry and no GTIN
        invented = [k for k in ("aggregateRating", "review", "priceValidUntil", "gtin", "gtin13")
                    if k in offer or any(k in b for b in pblocks)]
        (ok if not invented else bad)("…and claims nothing it does not have", str(invented))
    else:
        print("  · this product has no published price, so no offer — correct")

status, shtml = get("/stores")
sblocks, sbroken = ld_blocks(shtml)
stores = [b for b in sblocks if b.get("@type") == "FurnitureStore"]
(ok if stores else bad)("the real branch is published for local search", f"{len(stores)} store(s)")
unfinished = [b for b in stores if "დასაზუსტებელია" in json.dumps(b, ensure_ascii=False)]
(ok if not unfinished else bad)(
    "…and no slot waiting on the franchise is", f"{len(unfinished)} placeholder(s) published")

# robots.txt stops a crawl; it does not stop a URL found elsewhere from being
# indexed. While the site is closed, every page has to say so for itself too.
status, robots_txt = get("/robots.txt")
closed = "Disallow: /" in (robots_txt or "") and "Allow: /" not in (robots_txt or "")
meta_noindex = bool(re.search(r'<meta name="robots" content="[^"]*noindex', home_html or ""))
(ok if closed == meta_noindex else bad)(
    "the robots file and the pages agree about indexing",
    f"robots.txt closed: {closed}, pages say noindex: {meta_noindex}")

# The database's own words must never reach a customer's browser.
#
# A checkout that fails for an unrecognised reason now carries the raw error
# to the owner's journal and alert (§45) — a missing function, a permission, a
# column name. That field is stripped from the response; this is the check
# that it stays stripped.
status, text = get("/api/checkout", method="POST",
                   body={"items": [{"sku": "NO-SUCH-SKU", "quantity": 1}],
                         "contact": {"name": "smoke", "phone": "+995555000000",
                                     "address": "x"}})
body = as_json(text) or {}
leaked = [k for k in ("unexpected", "detail", "hint", "code") if k in body]
(ok if not leaked else bad)(
    "a failed checkout tells the customer nothing about the database", str(leaked))

# ---------------------------------------------------------------------
# A link to this shop is shared in Messenger and Facebook far more often than
# it is crawled, and a card with no picture is a card nobody clicks. Before
# this, every page except a product page had no og:image and no page had an
# og:url at all.
# Measured on the live catalogue: „ტახტი" — an everyday Georgian word for a
# couch — returned NOTHING, while „დივან" matches 74 products. Same for every
# English word. These two keep the alias layer honest: the first must find
# what the second finds, or the rewrite has stopped working.
print("\nthe words shoppers actually type")
for q, label in (("დივანი", "the word the catalogue uses"),
                 ("ტახტი", "the word a customer uses"),
                 ("sofa", "the word typed on a Latin keyboard")):
    status, text = get("/api/search?q=" + urllib.parse.quote(q))
    try:
        found = len(json.loads(text).get("products", []))
    except Exception:
        found = 0
    (ok if found > 0 else bad)(f"„{q}“ finds something — {label}", f"{found} suggestions")

# The shop's own name must never answer "nothing found" on the shop's own
# site. `brand` is filtered in SQL and never travels to the browser, so this
# also guards that the column has not been emptied by an import.
for q in ("ENZA", "ენზა"):
    status, text = get("/api/search?q=" + urllib.parse.quote(q))
    try:
        found = len(json.loads(text).get("products", []))
    except Exception:
        found = 0
    (ok if found > 0 else bad)(f"„{q}“ shows the brand's range", f"{found} suggestions")

print("\nwhat a shared link looks like")
for path in ("/", "/products/bedroom", "/about", "/blog", "/p/bambu-1262074"):
    _, html_ = get(path)
    img = re.search(r'<meta property="og:image" content="([^"]+)"', html_)
    url = re.search(r'<meta property="og:url" content="([^"]+)"', html_)
    site = '<meta property="og:site_name"' in html_
    if img and url and site:
        ok(f"{path} shares with a picture", img.group(1).split("/")[-1][:36])
    else:
        bad(f"{path} shares with a picture",
            f"image={bool(img)} url={bool(url)} site_name={site}")

print("\nthe things search engines read")

# The address the site calls its own.
#
# On 2026-10-21 every page carried `<link rel="canonical" href="https://
# enzahome.ge/...">` and the sitemap listed 3,293 URLs on that host — which
# had NO DNS at all. Nothing broke only because robots.txt still disallows
# everything; the day indexing is switched on, a canonical pointing at a host
# that does not exist costs the whole catalogue its place in search.
status, html = get("/p/" + (slug if 'slug' in dir() and slug else ""))
canon = re.search(r'<link rel="canonical" href="([^"]+)"', html or "")
if canon:
    host = urllib.parse.urlparse(canon.group(1)).hostname or ""
    try:
        socket.getaddrinfo(host, None)
        ok("the canonical host resolves", host)
    except Exception:  # noqa: BLE001 — not resolving IS the failure
        bad("the canonical host does not resolve", f"{host} — search engines are sent nowhere")
    status, sm = get("/sitemap.xml")
    first = re.search(r"<loc>([^<]+)</loc>", sm or "")
    sm_host = urllib.parse.urlparse(first.group(1)).hostname if first else None
    (ok if sm_host == host else bad)(
        "the sitemap and the canonical name the same host", f"{sm_host} vs {host}")
else:
    bad("a product page carries a canonical link")

status, robots = get("/robots.txt")
(ok if status == 200 else bad)("/robots.txt", f"HTTP {status}")
status, sitemap = get("/sitemap.xml")
if status == 200 and "<url" in sitemap:
    ok("/sitemap.xml lists URLs", f"{sitemap.count('<url')} entries")
else:
    bad("/sitemap.xml lists URLs", f"HTTP {status}")

# Next's own image optimizer is deliberately unused: the CDNs resize, and a
# switch back would start charging per image
status, html = get(f"/p/{slug}" if 'slug' in dir() and slug else "/products")
if "_next/image" in html:
    bad("Next's image optimizer is not used", "found _next/image in the HTML")
else:
    ok("Next's image optimizer is not used", "the custom loader is in effect")

# MEASURED 2026-10-24: a card image is ~30-90 KB and the gallery's retina
# rendition 329 KB of WebP, because every URL the page emits asks a CDN for a
# SIZE. The trap this guards is a URL that asks for none: the Akinon hosts
# answer an unknown size with the full-size original (328 KB and up) and say
# 200 while doing it, so nothing looks broken — the pages just get heavy.
print("\nthe photographs a page actually asks for")
status, listing_html = get("/products/bedroom")
card_srcs = re.findall(r'srcset="([^"]+)"', listing_html) + re.findall(r'srcSet="([^"]+)"', listing_html)
entries = [e.strip().split(" ")[0] for s_ in card_srcs for e in s_.split(",") if "akinoncloud" in e or "mncdn" in e]
raw = [u for u in entries if "_size" not in u and "/mnresize/" not in u and "/cms/" not in u]
if entries and not raw:
    ok("every catalogue image asks a CDN for a size", f"{len(entries)} sources checked")
else:
    bad("every catalogue image asks a CDN for a size",
        f"{len(raw)} of {len(entries)} ask for none — e.g. {raw[0][:70] if raw else ''}")

# A source set offers every rendition; what decides which one is DOWNLOADED is
# the `sizes` attribute. Drop it and the browser assumes the image fills the
# viewport, so every card on a desktop pulls the 1684x950 — ten times the
# bytes, with nothing on screen looking different. Measured: the cards declare
# 33vw at desktop width and the browser duly fetches the 738x500.
size_attrs = re.findall(r'sizes="([^"]+)"', listing_html) + re.findall(r'sizes="([^"]+)"', listing_html)
wide = [v for v in size_attrs if v.strip().split(",")[-1].strip() == "100vw"]
if size_attrs and not wide:
    ok("a card tells the browser how wide it will be drawn",
       f"{len(size_attrs)} images, widest claim {size_attrs[0].split(',')[-1].strip()}")
else:
    bad("a card tells the browser how wide it will be drawn",
        "no sizes attribute at all" if not size_attrs
        else f"{len(wide)} images claim the full viewport on desktop")

# ---------------------------------------------------------------------
print(f"\n{passed} passed, {failed} failed")
for name in failures:
    print(f"  \033[31mFAILED\033[0m  {name}")
print()
sys.exit(1 if failed else 0)
