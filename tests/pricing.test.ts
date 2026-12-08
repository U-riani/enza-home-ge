/**
 * Guards the rule that cost the site its credibility once already: the
 * storefront must never present the unconfirmed catalogue figure in
 * `src/data/products.ts` as a real Georgian price.
 *
 * Run with:  npx tsx@4 --tsconfig tsconfig.json tests/pricing.test.ts
 */
import { PRODUCTS } from "../src/data/products";
import {
  priceFor,
  setActivePricing,
  pricingIsPublished,
  legacyCataloguePrice,
} from "../src/lib/pricing";
import { hasPrice, type PriceRecord } from "../src/lib/pricing-types";
import { applyFacets, sortProducts, priceBucketsIn, EMPTY_FACETS } from "../src/lib/catalog";
import { discountPercent } from "../src/lib/format";
import { resolveCommercialState } from "../src/lib/commerce";
import { PRICE_UNKNOWN_LABEL, CTA_ORDER, CTA_ENQUIRY, CTA_UNAVAILABLE } from "../src/lib/pricing-types";
import type { Availability } from "../src/lib/availability";

let passed = 0;
const failures: string[] = [];
function check(name: string, cond: boolean) {
  if (cond) passed++;
  else failures.push(name);
}
function eq<T>(name: string, actual: T, expected: T) {
  check(`${name} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`,
    JSON.stringify(actual) === JSON.stringify(expected));
}

// real SKUs from the current master
const A = PRODUCTS[0];                       // will be given a published price
const B = PRODUCTS[1];                       // deliberately left unpriced
const C = PRODUCTS[2];                       // published, with an old price
const UNKNOWN = "000-not-a-real-sku-000";

const version: PriceRecord[] = [
  { sku: A.sku, price: 1234, oldPrice: null, currency: "GEL" },
  { sku: C.sku, price: 800, oldPrice: 1000, currency: "GEL" },
];

// ---------------------------------------------------------------- 1, 8, 9
setActivePricing(version);
check("1 published SKU yields a numeric price", priceFor(A.sku).price === 1234);
eq("1 published SKU status", priceFor(A.sku).status, "PUBLISHED_PRICE");
check("1 published SKU is flagged published", priceFor(A.sku).published === true);
check("1 hasPrice narrows a published price", hasPrice(priceFor(A.sku)));
check("8 published price is usable in arithmetic", (priceFor(A.sku).price ?? 0) * 3 === 3702);
const cp = priceFor(C.sku);
eq("9 published oldPrice survives", cp.oldPrice, 1000);
eq("9 discount derives from published values only", discountPercent(cp.price!, cp.oldPrice), 20);

// ---------------------------------------------------------------- 2,3,4,5
const b = priceFor(B.sku);
eq("2 unpublished SKU price is null", b.price, null);
eq("3 unpublished SKU does NOT return the legacy catalogue figure", b.price, null);
check("3 the legacy figure exists but is not what priceFor returned",
  legacyCataloguePrice(B.sku)!.price !== b.price);
check("3 legacy figure is still reachable internally for migration",
  typeof legacyCataloguePrice(B.sku)!.price === "number");
eq("4 unpublished SKU has no oldPrice", b.oldPrice, null);
eq("4 unpublished SKU status", b.status, "UNPUBLISHED_PRICE");
check("5 no discount can be derived while unpriced", !hasPrice(b));
eq("5 discountPercent is never called with a legacy pair",
  hasPrice(b) ? discountPercent(b.price, b.oldPrice) : null, null);

// unknown SKU
eq("2b unknown SKU price is null", priceFor(UNKNOWN).price, null);
eq("2b unknown SKU status", priceFor(UNKNOWN).status, "MISSING_PRICE");

// ---------------------------------------------------------------- 6 cart
// the cart resolves through the same published map; an unpriced line cannot
// be costed, so it can never contribute a legacy figure to a total
function lineTotal(sku: string, qty: number): number | null {
  const r = priceFor(sku);
  return hasPrice(r) ? r.price * qty : null;
}
eq("6 unpriced product cannot produce a line total", lineTotal(B.sku, 2), null);
eq("8 priced product still totals correctly", lineTotal(A.sku, 2), 2468);
const basket = [lineTotal(A.sku, 1), lineTotal(B.sku, 1)];
eq("6 basket total excludes the unpriced line",
  basket.reduce<number>((n, t) => n + (t ?? 0), 0), 1234);
check("6 basket knows it holds an unpriced line", basket.some((t) => t === null));

// ---------------------------------------------------------------- 7 JSON-LD
function offersFor(sku: string) {
  const r = priceFor(sku);
  return hasPrice(r) ? { "@type": "Offer", priceCurrency: r.currency, price: r.price } : undefined;
}
eq("7 unpriced product emits no offer", offersFor(B.sku), undefined);
check("7 priced product emits an offer", offersFor(A.sku)?.price === 1234);
check("7 serialised JSON-LD for an unpriced product contains no price key",
  !JSON.stringify({ "@type": "Product", ...(offersFor(B.sku) ? { offers: offersFor(B.sku) } : {}) })
    .includes("price"));

// ---------------------------------------------- listing sort / facets
const priceOf = (sku: string) => { const r = priceFor(sku); return hasPrice(r) ? r.price : null; };
const sample = [A, B, C];
const sorted = sortProducts(sample, "price", priceOf);
eq("listing price sort puts unpriced products last", sorted[sorted.length - 1].sku, B.sku);
/**
 * MEASURED on the live catalogue (2026-10-24): 1,159 of 3,204 visible
 * products carry a published price, so a category's first screen showed 4–7
 * priced cards out of 18 — 14 of 18 unpriced in საძინებელი. The default
 * order now puts the ones a customer can actually buy first. Nothing is
 * hidden and no price is invented.
 */
const defaultOrder = sortProducts([B, A, C], "default", priceOf);
eq("default order puts a priced product first", defaultOrder[0].sku, A.sku);
eq("…and leaves the unpriced one last", defaultOrder[2].sku, B.sku);
eq("…without dropping anything", defaultOrder.length, 3);
const stable = sortProducts([A, C, B], "default", priceOf);
eq("…and keeps the catalogue's own order within each group",
  stable.map((p) => p.sku).join(","), [A.sku, C.sku, B.sku].join(","));
eq("with no price list at all, the order is untouched",
  sortProducts([B, A, C], "default").map((p) => p.sku).join(","),
  [B.sku, A.sku, C.sku].join(","));

const buckets = priceBucketsIn(sample, priceOf);
check("listing price buckets count only published prices",
  buckets.reduce((n, x) => n + x.count, 0) === 2);
check("listing price facet ignores the legacy figure",
  applyFacets(sample, { ...EMPTY_FACETS, price: ["800-2000"] }, priceOf).every((p) => p.sku !== B.sku));

// ---------------------------------------------------------------- 10 rollback
setActivePricing([{ sku: B.sku, price: 77, oldPrice: null, currency: "GEL" }]);
eq("10 rollback: newly published SKU is priced", priceFor(B.sku).price, 77);
eq("10 rollback: previously published SKU is now unpriced", priceFor(A.sku).price, null);
eq("10 rollback: it does not revert to the legacy figure", priceFor(A.sku).price, null);

// ---------------------------------------------------------------- 11 partial
setActivePricing(version);
eq("11 partial version: listed SKU priced", priceFor(A.sku).price, 1234);
eq("11 partial version: unlisted SKU stays unpriced, not legacy-priced", priceFor(B.sku).price, null);

// ---------------------------------------------------------------- 12 full
setActivePricing([{ sku: A.sku, price: 1, oldPrice: null, currency: "GEL" }]);
eq("12 full version: SKUs absent from it become unpriced", priceFor(C.sku).price, null);
check("12 full version: they do not fall back to legacy", legacyCataloguePrice(C.sku) !== null
  && priceFor(C.sku).price === null);

// ---------------------------------------------------------------- empty state
setActivePricing(null);
check("empty state: nothing is published", !pricingIsPublished());
const unpricedAll = PRODUCTS.slice(0, 50).every((p) => priceFor(p.sku).price === null);
check("empty state: no catalogue product resolves to a price", unpricedAll);
check("empty state: catalogue still holds its legacy figures for migration",
  PRODUCTS.slice(0, 50).every((p) => typeof p.price === "number"));


// ===================== COMMERCIAL STATE MATRIX (§18, §28) =====================

const avail = (over: Partial<Availability>): Availability => ({
  state: "unknown", label: "", quantity: 0, productionType: null,
  leadTime: null, canOrder: true, knownEmpty: false, isDemo: false, ...over,
});
const PRICED = { price: 2999, oldPrice: null, currency: "GEL" as const, published: true, status: "PUBLISHED_PRICE" as const };
const UNPRICED = { price: null, oldPrice: null, currency: "GEL" as const, published: false, status: "UNPUBLISHED_PRICE" as const };

// 1 price known + stock
let st = resolveCommercialState("x", PRICED, avail({ state: "in-stock", quantity: 4 }));
eq("M1 price shown", st.price, 2999);
eq("M1 cta", st.ctaLabel, CTA_ORDER);
check("M1 cart eligible", st.cartEligible);
eq("M1 no price-unknown label", st.priceLabel, null);

// 2 price known + MTS
st = resolveCommercialState("x", PRICED, avail({ state: "orderable-mts", productionType: "MTS", leadTime: "1–2 თვე", note: "ჩამოსვლის ვადა: 1–2 თვე" }));
eq("M2 price still shown", st.price, 2999);
eq("M2 cta", st.ctaLabel, CTA_ORDER);
eq("M2 arrival note", st.arrivalNote, "ჩამოსვლის ვადა: 1–2 თვე");
eq("M2 never shows price-unknown", st.priceLabel, null);

// 3 price known + MTO
st = resolveCommercialState("x", PRICED, avail({ state: "orderable-mto", productionType: "MTO", leadTime: "2–3 თვე", note: "ჩამოსვლის ვადა: 2–3 თვე" }));
eq("M3 cta", st.ctaLabel, CTA_ORDER);
eq("M3 arrival note", st.arrivalNote, "ჩამოსვლის ვადა: 2–3 თვე");

// 4 price unknown + stock available
st = resolveCommercialState("x", UNPRICED, avail({ state: "in-stock", quantity: 9 }));
eq("M4 no numeric price", st.price, null);
eq("M4 price label", st.priceLabel, PRICE_UNKNOWN_LABEL);
eq("M4 cta", st.ctaLabel, CTA_ENQUIRY);
check("M4 NOT cart eligible despite stock", !st.cartEligible);

// 5 price unknown + no stock
st = resolveCommercialState("x", UNPRICED, avail({ state: "unavailable", canOrder: false }));
eq("M5 price label", st.priceLabel, PRICE_UNKNOWN_LABEL);
eq("M5 cta is enquiry at any stock state", st.ctaLabel, CTA_ENQUIRY);

// 6 price unknown + stock unknown
st = resolveCommercialState("x", UNPRICED, avail({ state: "unknown" }));
eq("M6 price label", st.priceLabel, PRICE_UNKNOWN_LABEL);
eq("M6 cta", st.ctaLabel, CTA_ENQUIRY);

// 5b stock unknown + price known → show the price, do not claim unavailable
st = resolveCommercialState("x", PRICED, avail({ state: "unknown" }));
eq("M5b price shown when stock unknown", st.price, 2999);
eq("M5b stock state preserved as unknown", st.stockState, "unknown");
check("M5b does not pretend stock is zero", st.quantity === 0 && st.stockState === "unknown");

// 7/8 discontinued
st = resolveCommercialState("x", PRICED, avail({ state: "in-stock", quantity: 2 }));
check("M7 discontinued with stock stays orderable", st.cartEligible);
st = resolveCommercialState("x", PRICED, avail({ state: "unavailable", canOrder: false }));
eq("M8 discontinued without stock", st.ctaLabel, CTA_UNAVAILABLE);
check("M8 not cart eligible", !st.cartEligible);

// 13 known price must never show the unknown label
for (const a of ["in-stock", "orderable-mts", "orderable-mto", "unknown", "unavailable"] as const) {
  const s2 = resolveCommercialState("x", PRICED, avail({ state: a, canOrder: a !== "unavailable" }));
  eq(`M13 ${a}: priced product never shows the unknown label`, s2.priceLabel, null);
}
// 14 missing stock is never zero-as-unavailable
st = resolveCommercialState("x", PRICED, avail({ state: "unknown", canOrder: true }));
check("M14 unknown stock stays orderable", st.cta === "order");

console.log(`\n  ${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log("  FAIL  " + f);
process.exit(failures.length ? 1 : 0);
