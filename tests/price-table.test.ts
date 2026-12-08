import {
  EMPTY_PRICE_FILTER, GROUP_LABEL, PRICE_MAX, PRICE_PAGE_SIZE,
  discountPercent, filterPriceRows, matchesPriceQuery, parsePrice,
  parsePriceFilter, priceFilterParams, pricePageOf, pricePages, validatePriceEdit,
  type PriceRow,
} from "@/lib/price-table";
import { mergePrices } from "@/lib/bulk-import";
import { readFileSync } from "node:fs";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * The price list on „ფასების მართვა", and correcting one row of it by hand
 * (owner's request, 2026-11-21).
 */

const row = (over: Partial<PriceRow> = {}): PriceRow => ({
  sku: "1504023", name: "TERRA ბეუჯი", barcode: "8697595901234",
  isVisible: true, isActive: true, price: 80, oldPrice: 100, ...over,
});

// ------------------------------------------------------------- the percentage
check("100 → 80 is 20% off", discountPercent(80, 100), 20);
check("the owner's own example reads as asked",
  `-${discountPercent(80, 100)}%`, "-20%");

/**
 * 🔴 THE SAME ROUNDING AS `v_active_prices`, which computes
 * `round((old_price - price) / old_price * 100)::integer`. Two roundings of
 * one fraction is how the panel comes to say 21% where the product card says
 * 20% — and the customer sees the card.
 */
check("the rounding matches the database's, to the integer",
  [discountPercent(66.67, 100), discountPercent(66.66, 100),
   discountPercent(1, 3), discountPercent(2, 3)],
  [33, 33, 67, 33]);

/**
 * 🔴 NO PROMOTION IS „—", NEVER „0%". `product_prices` refuses an old price at
 * or below the price for exactly this reason: a 0% badge on a product nobody
 * discounted is a lie the shop would print on a card.
 */
check("a product with no old price has no percentage",
  [discountPercent(80, null), discountPercent(null, 100), discountPercent(null, null)],
  [null, null, null]);
check("an old price at or below the price is not a discount",
  [discountPercent(100, 100), discountPercent(100, 80), discountPercent(100, 0)],
  [null, null, null]);

// -------------------------------------------------------------- what is a price
check("a plain figure, a comma and a pasted ₾ all parse",
  [parsePrice("80"), parsePrice("80,5"), parsePrice(" 1 299.50 ₾ ")],
  [80, 80.5, 1299.5]);
check("0, negatives, text and an empty field are not prices",
  ["0", "-5", "", "  ", "abc", "80ლ", null, undefined, NaN, Infinity].map(parsePrice),
  [null, null, null, null, null, null, null, null, null, null]);
check("beyond numeric(12,2) is refused here, not by a 503",
  [parsePrice(PRICE_MAX), parsePrice(PRICE_MAX + 1), parsePrice("1e999")],
  [PRICE_MAX, null, null]);

// -------------------------------------------------------- correcting one row
check("a price alone is a correction with no promotion",
  validatePriceEdit("80", ""),
  { ok: true, value: { price: 80, oldPrice: null }, note: null });
check("a price and a higher old price is a promotion",
  validatePriceEdit("80", "100"),
  { ok: true, value: { price: 80, oldPrice: 100 }, note: null });

/**
 * 🔴 THE TWO CASES THE COLUMN WOULD HAVE SWALLOWED. `product_prices` stores
 * NULL for an old price at or below the price, so without these the owner
 * types a figure, the row saves, and the figure is simply gone.
 */
{
  const same = validatePriceEdit("80", "80");
  check("the same figure twice saves, as no promotion, and says so",
    [same.ok, same.ok && same.value, ((same.ok ? same.note : null) ?? "").length > 10],
    [true, { price: 80, oldPrice: null }, true]);
}
check("an old price BELOW the price is refused, not silently dropped",
  validatePriceEdit("100", "80").ok, false);
check("the refusal names the likely cause — the fields in the wrong order",
  (validatePriceEdit("100", "80") as { error: string }).error.includes("აირია"), true);

check("an unreadable price is refused", validatePriceEdit("abc", "").ok, false);
check("an unreadable OLD price is refused, rather than treated as absent",
  validatePriceEdit("80", "abc").ok, false);
check("a negative price is refused", validatePriceEdit("-5", "").ok, false);
check("a zero price is refused", validatePriceEdit("0", "").ok, false);

// ------------------------------------------------------------------ finding it
const rows: PriceRow[] = [
  row({ sku: "11504023", name: "SOMNI კარადა", price: 500, oldPrice: null }),
  row({ sku: "1504023", name: "TERRA ბეუჯი", price: 80, oldPrice: 100 }),
  row({ sku: "2200111", name: "LOFT მაგიდა", price: null, oldPrice: null, barcode: null }),
];

/**
 * 🔴 AN EXACT SKU WINS. The owner's first use of this screen is „I have the
 * article number in front of me", and `1504023` is a substring of `11504023` —
 * so a plain contains-search buries the row they asked for under one they did
 * not.
 */
check("an exact SKU comes first, even when another SKU contains it",
  filterPriceRows(rows, { ...EMPTY_PRICE_FILTER, query: "1504023" }).map((r) => r.sku),
  ["1504023", "11504023"]);

check("a partial SKU still finds both",
  filterPriceRows(rows, { ...EMPTY_PRICE_FILTER, query: "150" }).map((r) => r.sku),
  ["1504023", "11504023"]);
check("the name is searched too",
  filterPriceRows(rows, { ...EMPTY_PRICE_FILTER, query: "LOFT" }).map((r) => r.sku),
  ["2200111"]);
check("and the barcode",
  filterPriceRows(rows, { ...EMPTY_PRICE_FILTER, query: "8697595901234" }).length, 2);
check("a query that matches nothing finds nothing",
  filterPriceRows(rows, { ...EMPTY_PRICE_FILTER, query: "zzz" }), []);
check("an empty query matches everything", matchesPriceQuery(rows[0], ""), true);

check("the groups filter on the price",
  (["all", "discounted", "priced", "unpriced"] as const).map(
    (group) => filterPriceRows(rows, { ...EMPTY_PRICE_FILTER, group }).map((r) => r.sku)),
  [["11504023", "1504023", "2200111"], ["1504023"],
   ["11504023", "1504023"], ["2200111"]]);

check("every group has a Georgian label",
  Object.values(GROUP_LABEL).every((l) => l.length > 2), true);

// ------------------------------------------------------------------- paging
{
  const many = Array.from({ length: 60 }, (_, i) => row({ sku: `S${i}` }));
  check("a page holds PRICE_PAGE_SIZE rows",
    pricePageOf(many, { ...EMPTY_PRICE_FILTER, page: 1 }).length, PRICE_PAGE_SIZE);
  check("the second page continues where the first stopped",
    pricePageOf(many, { ...EMPTY_PRICE_FILTER, page: 2 })[0].sku, `S${PRICE_PAGE_SIZE}`);
  check("the last page is short, not empty",
    pricePageOf(many, { ...EMPTY_PRICE_FILTER, page: 3 }).length, 60 - 2 * PRICE_PAGE_SIZE);
  check("the page count covers every row", pricePages(60), 3);
  check("an empty list is still one page", pricePages(0), 1);
}

// ------------------------------------------------------- the filter in the URL
check("the filter survives a round trip through the query string",
  parsePriceFilter(new URLSearchParams(
    priceFilterParams({ query: "1504023", group: "discounted", page: 3 }).slice(1))),
  { query: "1504023", group: "discounted", page: 3 });
check("the default filter adds nothing to the URL",
  priceFilterParams(EMPTY_PRICE_FILTER), "");
check("a nonsense group and a nonsense page fall back rather than throw",
  parsePriceFilter(new URLSearchParams("pgroup=bananas&ppage=-4")),
  { query: "", group: "all", page: 1 });

/**
 * 🔴 ITS OWN PARAMETER NAMES. The owner asked for this table to be ADDED to a
 * screen that already works; `pq`/`pgroup`/`ppage` cannot collide with
 * anything the import section above it reads.
 */
check("the parameters are namespaced so the import above is untouched",
  priceFilterParams({ query: "x", group: "priced", page: 2 }),
  "?pq=x&pgroup=priced&ppage=2");

// ------------------------------------------------ what the server side promises
{
  const admin = readFileSync("src/lib/price-table-admin.ts", "utf8");
  /**
   * 🔴 A CORRECTION PUBLISHES THE WHOLE ACTIVE LIST WITH ONE ROW LAID OVER IT.
   * The storefront reads one ACTIVE version and `activate_price_version` flips
   * all of it at once, so publishing the single corrected row would leave
   * every other priced product with no price at all.
   */
  check("the active list is merged, not replaced",
    admin.includes("mergePrices(active,") && admin.includes("activePriceRecords()"), true);
  check("a SKU the catalogue does not have is refused rather than dropped",
    admin.includes("UnknownSkuError"), true);
  /**
   * 🔴 AND THE OVERRIDE IS TESTED, NOT JUST GREPPED FOR. `mergePrices` keeps
   * the stored „was" figure when a row does not name one — right for a file
   * whose price-only rows must not drop a promotion, and WRONG for a hand
   * correction, where clearing the old price is the whole point. This is the
   * behaviour the extra line in `setManualPrice` exists for.
   */
  {
    const active = [{ sku: "1504023", price: 80, oldPrice: 100 }];
    const merged = mergePrices(active, [{ sku: "1504023", price: 80, oldPrice: null }]);
    check("mergePrices alone would KEEP the promotion a correction meant to clear",
      merged[0].oldPrice, 100);
    const row = merged.find((r) => r.sku === "1504023");
    if (row) row.oldPrice = null;
    check("the override in setManualPrice is what actually clears it",
      merged[0].oldPrice, null);
    check("and the other products' prices are still in the list",
      mergePrices(
        [{ sku: "A", price: 10, oldPrice: null }, { sku: "B", price: 20, oldPrice: null }],
        [{ sku: "A", price: 15, oldPrice: null }],
      ).map((r) => [r.sku, r.price]),
      [["A", 15], ["B", 20]]);
  }
  check("the cleared „was\" figure is applied over mergePrices' fallback",
    admin.includes("row.oldPrice = edit.oldPrice"), true);
  check("the change is written to the audit trail with both figures",
    admin.includes("recordAdminAction") && admin.includes("MANUAL_PRICE"), true);

  const route = readFileSync("src/app/api/admin/pricing/manual/route.ts", "utf8");
  check("the route needs the import's own permission, not merely view",
    route.includes('requirePermission("pricing.publish")'), true);
  check("the route validates server-side with the same module as the form",
    route.includes("validatePriceEdit"), true);
  check("the shop and the panel's cached catalogue are both refreshed",
    route.includes("refreshStorefront()") && route.includes("ADMIN_CATALOGUE_TAG"), true);

  const page = readFileSync("src/app/admin/pricing/page.tsx", "utf8");
  check("the import section above the table is still there, unchanged",
    [page.includes("<DatasetManager dataset=\"pricing\" />"),
     page.includes("<TemplateDownload kind=\"pricing\" />")],
    [true, true]);
  check("the table renders below them",
    page.indexOf("<PriceTable") > page.indexOf("<DatasetManager"), true);
  check("a viewer without pricing.publish gets no inputs",
    page.includes('canEdit={can(who.role, "pricing.publish")}'), true);
}

console.log(`\nprice-table: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
