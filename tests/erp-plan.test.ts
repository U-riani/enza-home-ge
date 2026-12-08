import {
  SELLABLE_WAREHOUSES, planFeed, planLinks, planWarehouses,
  type ErpProduct, type ErpQuantity, type OurProduct,
} from "@/lib/erp/plan";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- §11 warehouses ---------------------------------------------------
const warehouses = planWarehouses([
  { warehouse_id: "1610050100", warehouse_name: "საწყობი - Enza Home Agmashenebeli" },
  { warehouse_id: "1610888600", warehouse_name: "საწყობი - General Lilo" },
  { warehouse_id: "1611050000", warehouse_name: "საქონელი გზაში - Enza Home" },
  { warehouse_id: "1612050000", warehouse_name: "დროებითი საწყობი ინვენარიზაციისთვის" },
]);
check("every warehouse is created, sellable or not", warehouses.length, 4);
check("a shop is sellable online",
  warehouses.find((w) => w.apex_warehouse_code === "1610050100")?.is_sellable_online, true);
check("the central warehouse is sellable",
  warehouses.find((w) => w.apex_warehouse_code === "1610888600")?.is_sellable_online, true);
check("goods in transit are NOT sellable",
  warehouses.find((w) => w.apex_warehouse_code === "1611050000")?.is_sellable_online, false);
check("an inventory-count warehouse is NOT sellable — it held 1,947 units",
  warehouses.find((w) => w.apex_warehouse_code === "1612050000")?.is_sellable_online, false);
check("exactly six warehouses are sellable", SELLABLE_WAREHOUSES.size, 6);
check("a nameless warehouse falls back to its code, never to an empty name",
  planWarehouses([{ warehouse_id: "X1", warehouse_name: "" }])[0].name, "X1");
check("a warehouse with no id is dropped",
  planWarehouses([{ warehouse_id: "  ", warehouse_name: "ghost" }]).length, 0);

// ---- §10 the product link --------------------------------------------
const theirs: ErpProduct[] = [
  { product_id: "AAA1", barcode: "1003700" },
  { product_id: "BBB2", barcode: "0100" },      // a leading zero, as 27 of theirs have
  { product_id: "CCC3", barcode: "1556433" },
  { product_id: "DDD4", barcode: null },
  { product_id: "EEE5", barcode: "  " },
];
const ours: OurProduct[] = [
  { sku: "1003700", apex_product_code: null },  // to be linked
  { sku: "0100", apex_product_code: null },     // leading zero must survive
  { sku: "1556433", apex_product_code: "CCC3" },// already correct
  { sku: "9999999", apex_product_code: null },  // the ERP has never heard of it
  { sku: "1003700-OLD", apex_product_code: null },
];

const plan = planLinks(ours, theirs);
check("a blank code is filled",
  plan.links, [{ sku: "1003700", apex_product_code: "AAA1" },
               { sku: "0100", apex_product_code: "BBB2" }]);
check("a leading zero is matched, not stripped",
  plan.links.some((l) => l.sku === "0100"), true);
check("an already correct link is counted, not rewritten", plan.unchanged, 1);
check("a product the ERP does not have is simply skipped",
  plan.links.some((l) => l.sku === "9999999"), false);
check("a null or blank barcode links nothing", plan.links.length, 2);

// a product already pointing somewhere else is reported, never moved
const conflicting = planLinks(
  [{ sku: "1003700", apex_product_code: "OTHER" }], theirs);
check("an existing different code is not overwritten", conflicting.links, []);
check("…it is reported as a conflict instead",
  conflicting.conflicts, [{ sku: "1003700", stored: "OTHER", incoming: "AAA1" }]);

// their side duplicating a barcode is a bridge that is not a bridge
const dupes = planLinks(
  [{ sku: "777", apex_product_code: null }],
  [{ product_id: "P1", barcode: "777" }, { product_id: "P2", barcode: "777" }],
);
check("a duplicated barcode is reported", dupes.duplicateBarcodes, ["777"]);
check("…and the first occurrence is the one used",
  dupes.links, [{ sku: "777", apex_product_code: "P1" }]);

// ---- §17 the feed -----------------------------------------------------
const quantities: ErpQuantity[] = [
  { product_id: "AAA1", warehouse_id: "1610050100", live_qty: "3.0000" },
  { product_id: "AAA1", warehouse_id: "1611050000", live_qty: "0.0000" },
  { product_id: "ZZZ9", warehouse_id: "1610050100", live_qty: "5.0000" }, // unlinked
  { product_id: "BBB2", warehouse_id: "1610050200", live_qty: "2.5000" }, // fractional
  { product_id: "BBB2", warehouse_id: "  ", live_qty: "1.0000" },         // no warehouse
];
const feed = planFeed(quantities, new Set(["AAA1", "BBB2"]));
check("only linked products reach the feed", feed.length, 3);
check("…and an unlinked one is left out, not sent as UNKNOWN_PRODUCT",
  feed.some((r) => r.product_code === "ZZZ9"), false);
check("trailing numeric zeros are trimmed as text", feed[0].quantity, "3");
check("a zero is kept — an empty shelf is a figure", feed[1].quantity, "0");
check("transit rows are still sent; availability filters them later",
  feed[1].warehouse_code, "1611050000");
// only all-zero decimals are trimmed: "3.0000" → "3". A genuinely fractional
// figure keeps every digit it arrived with, so the sync reports BAD_QUANTITY
// against the ERP's own value rather than against something this code shortened
check("a fractional quantity is passed through untouched for the sync to flag",
  feed[2].quantity, "2.5000");
check("…and is never rounded here", feed.some((r) => r.quantity === "3" && r.product_code === "BBB2"), false);
check("a row with no warehouse is dropped",
  feed.some((r) => r.warehouse_code === ""), false);
check("quantities stay strings — no float arithmetic anywhere",
  feed.every((r) => typeof r.quantity === "string"), true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
