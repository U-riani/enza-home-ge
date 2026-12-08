import {
  availabilityFor, availabilityForQuantity, setActiveBusinessData,
} from "@/lib/availability";
import {
  commercialStateFor, commercialStateForQuantity, liveQuantity,
} from "@/lib/commerce";
import { priceFor, setActivePricing } from "@/lib/pricing";
import { applyFacets, availabilityCounts, sortProducts, EMPTY_FACETS } from "@/lib/catalog";
import { AVAILABILITY_FILTERS } from "@/lib/availability";
import type { CardProduct } from "@/data/product-shape";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * Three products, covering what the live source can say about a SKU:
 *   MTS-1 — in the Master file, made to stock (has a lead time)
 *   MTO-1 — in the Master file, made to order
 *   GHOST — in neither snapshot, like the 1,983 products the ERP has no row for
 */
setActiveBusinessData({
  inventory: [
    { sku: "MTS-1", quantity: 4 } as never,
    { sku: "MTO-1", quantity: 0 } as never,
  ],
  master: [
    { sku: "MTS-1", productionType: "MTS", orderable: true } as never,
    { sku: "MTO-1", productionType: "MTO", orderable: true } as never,
  ],
});

// ---- the snapshot's answer must not have changed -----------------------
check("the snapshot still drives availabilityFor",
  availabilityFor("MTS-1").state, "in-stock");
check("…with its own quantity", availabilityFor("MTS-1").quantity, 4);
check("a zero in the snapshot falls through to the lead time",
  availabilityFor("MTO-1").state, "orderable-mto");
check("a product in neither snapshot is unknown, not unavailable",
  availabilityFor("GHOST").state, "unknown");
check("…and stays orderable", availabilityFor("GHOST").canOrder, true);

// ---- live stock replaces the figure -----------------------------------
check("live stock overrides the snapshot's quantity",
  availabilityForQuantity("MTS-1", 2).quantity, 2);
check("…and says so in the label",
  availabilityForQuantity("MTS-1", 2).label.includes("2"), true);
check("live stock can raise the figure too",
  availabilityForQuantity("MTO-1", 7).state, "in-stock");
check("a live figure is never demo data",
  availabilityForQuantity("MTS-1", 2).isDemo, false);

// ---- a real zero is a real zero, and still not a dead end -------------
check("a live zero on an MTS product reads as orderable with a lead time",
  availabilityForQuantity("MTS-1", 0).state, "orderable-mts");
check("…and can still be ordered", availabilityForQuantity("MTS-1", 0).canOrder, true);
check("a live zero on an MTO product keeps its own lead time",
  availabilityForQuantity("MTO-1", 0).state, "orderable-mto");
/**
 * A live zero and no data at all are different facts and must not share a
 * sentence. Before `out-of-stock` existed, a product the ERP reported as empty
 * read "დასაზუსტებელია" — word for word what a product nobody knows anything
 * about reads. Found on the live site: SKUs 1066800 and 1123498.
 */
check("a live zero with no Master row is OUT OF STOCK, not unknown",
  availabilityForQuantity("GHOST", 0).state, "out-of-stock");
check("…and remains orderable, because the sales team can still source it",
  availabilityForQuantity("GHOST", 0).canOrder, true);
check("…and says so rather than promising a check",
  availabilityForQuantity("GHOST", 0).label.includes("შეკვეთა შესაძლებელია"), true);
check("…and quotes no lead time it does not have",
  availabilityForQuantity("GHOST", 0).leadTime, null);
check("…and is never marked demo data", availabilityForQuantity("GHOST", 0).isDemo, false);

// the distinction only holds if NO data still reads as unknown
check("no live figure and no Master row is still unknown",
  availabilityForQuantity("GHOST", null).state, "unknown");
check("…which is what keeps 1,983 unlinked products sellable",
  availabilityForQuantity("GHOST", null).canOrder, true);

// a product WITH a lead time keeps it: the Master file is better information
check("a live zero on an MTS product still quotes its lead time",
  availabilityForQuantity("MTS-1", 0).state, "orderable-mts");

// ---- THE RULE THIS WHOLE CHANGE RESTS ON ------------------------------
// `null` means the live source has no row for the SKU. 1,983 of 4,355
// products are in that position; if that read as "none in stock" the site
// would stop selling nearly half its catalogue.
check("null means 'no data' and leaves the snapshot alone",
  availabilityForQuantity("MTS-1", null), availabilityFor("MTS-1"));
check("…for an unknown product too",
  availabilityForQuantity("GHOST", null), availabilityFor("GHOST"));
check("null is not read as zero",
  availabilityForQuantity("MTS-1", null).state, "in-stock");

// ---- the CTA follows availability, never the other way round ----------
check("an in-stock product can be ordered",
  availabilityForQuantity("MTS-1", 1).canOrder, true);
check("the quantity ceiling comes from the live figure",
  availabilityForQuantity("MTS-1", 3).quantity, 3);

// ---- what a live row contributes as a quantity ------------------------
/**
 * `liveQuantity` is the one reading of "the live source has no row for this
 * SKU". It used to be written out twice — once in the client hook and once
 * nowhere at all, because the server never looked at live stock. Two copies
 * are two chances to turn "unknown" into "none", so both callers go through
 * this.
 */
check("a row with data gives its figure", liveQuantity({ available: 7, has_data: true }), 7);
check("a real zero is a zero", liveQuantity({ available: 0, has_data: true }), 0);
check("a row without data is NOT zero",
  liveQuantity({ available: null, has_data: false }), null);
check("…even when it carries a figure anyway",
  liveQuantity({ available: 9, has_data: false }), null);
check("a missing row is null", liveQuantity(undefined), null);
check("so is an absent one", liveQuantity(null), null);
check("a null figure with data counts as none on the shelf",
  liveQuantity({ available: null, has_data: true }), 0);

// ---- the server page resolves the same state as the browser -----------
// The product page is prerendered. Until this existed its HTML and its
// structured data quoted the Excel snapshot: of the 122 products that file
// covers, 30 stated a quantity the ERP disagreed with.
setActivePricing([{ sku: "MTS-1", price: 1200, oldPrice: null, currency: "GEL" }]);

check("the server quotes the live figure, not the snapshot's 4",
  commercialStateForQuantity("MTS-1", priceFor("MTS-1"), 2).quantity, 2);
check("…and says it is in stock", 
  commercialStateForQuantity("MTS-1", priceFor("MTS-1"), 2).stockState, "in-stock");
check("a live zero on a made-to-stock product becomes a lead time",
  commercialStateForQuantity("MTS-1", priceFor("MTS-1"), 0).stockState, "orderable-mts");
check("…and is still orderable at its published price",
  commercialStateForQuantity("MTS-1", priceFor("MTS-1"), 0).cta, "order");
check("no live row leaves the server on the snapshot's answer",
  commercialStateForQuantity("MTS-1", priceFor("MTS-1"), null),
  commercialStateFor("MTS-1", priceFor("MTS-1")));

// an unpriced product never becomes purchasable because stock arrived
check("live stock does not publish a price",
  commercialStateForQuantity("GHOST", priceFor("GHOST"), 5).cta, "enquiry");
check("…and it cannot enter the basket",
  commercialStateForQuantity("GHOST", priceFor("GHOST"), 5).cartEligible, false);
check("…while a priced one can",
  commercialStateForQuantity("MTS-1", priceFor("MTS-1"), 5).cartEligible, true);

// ---- the filter beside the cards must read the same source --------------
/**
 * The listing's availability filter, its counts and its stock sort all used to
 * read the Excel snapshot while the cards read live stock. On 2026-10-21 that
 * meant the site offered "მარაგშია (116)" while the ERP had 794 products in
 * stock, and a product whose own card said "ადგილზე არ არის" could still sit
 * inside the in-stock filter.
 */
const card = (sku: string): CardProduct =>
  ({ id: sku, sku, colors: [], isNew: false } as unknown as CardProduct);
const items = [card("MTS-1"), card("MTO-1"), card("GHOST")];

// MTS-1: snapshot 4, live 0 · MTO-1: snapshot 0, live 6 · GHOST: no data either way
const stockOf = (sku: string) =>
  sku === "MTS-1" ? 0 : sku === "MTO-1" ? 6 : null;

check("without a lookup the counts are the snapshot's, unchanged",
  [...availabilityCounts(items).entries()].sort(),
  [["in-stock", 1], ["orderable-mto", 1], ["unknown", 1]].sort());
check("with one they are the ERP's",
  [...availabilityCounts(items, stockOf).entries()].sort(),
  [["in-stock", 1], ["orderable-mts", 1], ["unknown", 1]].sort());

const inStock = { ...EMPTY_FACETS, availability: ["in-stock" as const] };
check("the in-stock filter returns what the ERP says is in stock",
  applyFacets(items, inStock, undefined, stockOf).map((p) => p.sku), ["MTO-1"]);
check("…and not what the snapshot said was in stock",
  applyFacets(items, inStock, undefined, stockOf).some((p) => p.sku === "MTS-1"), false);
check("without a lookup it still answers from the snapshot",
  applyFacets(items, inStock).map((p) => p.sku), ["MTS-1"]);

check("the stock sort orders by the live figure",
  sortProducts(items, "stock", undefined, stockOf).map((p) => p.sku),
  ["MTO-1", "MTS-1", "GHOST"]);
check("…and by the snapshot when there is none",
  sortProducts(items, "stock").map((p) => p.sku)[0], "MTS-1");

/**
 * A tripwire, not a tautology. `listingQueryFromParams` used to keep its own
 * hand-written list of states and had already fallen behind: `out-of-stock`
 * was missing, so that checkbox would have been silently ignored the moment
 * live stock made the state appear. It now derives the list from this one, so
 * a seventh state has to be added here — and this check fails until it is.
 */
check("every availability state the engine can produce is offered as a filter",
  AVAILABILITY_FILTERS.map((f) => f.value),
  ["in-stock", "orderable-mts", "orderable-mto", "out-of-stock", "unavailable", "unknown"]);

// ---- an empty shelf may not enter the basket (§20, §29) ---------------
/**
 * The storefront must not offer what the checkout will refuse.
 *
 * `check_cart_availability` and `place_order` refuse a line whose product has
 * a stock row with not enough in it, and allow one with no row at all. On
 * 2026-10-21 — the day the nightly sync started zeroing shelves — 405 priced
 * products therefore showed "add to basket" over a shelf the ERP called empty,
 * and the last step rejected the order. `knownEmpty` is that distinction, and
 * it is the only one the database acts on.
 */
check("a live zero is known to be empty",
  availabilityForQuantity("MTS-1", 0).knownEmpty, true);
check("…including a product with no Master row",
  availabilityForQuantity("GHOST", 0).knownEmpty, true);
check("live stock on the shelf is not empty",
  availabilityForQuantity("MTS-1", 3).knownEmpty, false);
check("NO live row is not 'empty' — it is 'unknown'",
  availabilityForQuantity("MTS-1", null).knownEmpty, false);
check("…which is the rule that keeps the unlinked half of the catalogue selling",
  availabilityForQuantity("GHOST", null).knownEmpty, false);
check("the snapshot alone never claims a shelf is empty",
  availabilityFor("MTO-1").knownEmpty, false);

const priced = () => priceFor("MTS-1");
check("a priced product with stock can enter the basket",
  commercialStateForQuantity("MTS-1", priced(), 2).cartEligible, true);
check("a priced product the ERP calls empty CANNOT",
  commercialStateForQuantity("MTS-1", priced(), 0).cartEligible, false);
check("…but is still orderable through the request flow (§29)",
  commercialStateForQuantity("MTS-1", priced(), 0).cta, "order");
check("…and still says so on the page",
  commercialStateForQuantity("MTS-1", priced(), 0).orderable, true);
check("a product with no live row keeps its basket button",
  commercialStateForQuantity("MTS-1", priced(), null).cartEligible, true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
