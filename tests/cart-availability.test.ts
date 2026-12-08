import {
  firstShortage, parseShortage, shortageText, shortagesFor,
  type AvailabilityRow,
} from "@/lib/cart-availability";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const row = (p: Partial<AvailabilityRow>): AvailabilityRow => ({
  sku: "1", requested: 1, available: 1, has_stock_data: true, ok: true, ...p,
});

// ---- which line the customer is told about --------------------------
check("a full basket has no shortage",
  firstShortage([row({}), row({ sku: "2" })]), null);
check("an empty basket has no shortage", firstShortage([]), null);
check("the short line is found",
  firstShortage([row({}), row({ sku: "2", requested: 3, available: 1, ok: false })])?.sku, "2");
check("the biggest shortfall comes first",
  firstShortage([
    row({ sku: "a", requested: 3, available: 2, ok: false }),
    row({ sku: "b", requested: 9, available: 1, ok: false }),
  ])?.sku, "b");
check("a product with no stock data is never a shortage",
  firstShortage([row({ sku: "x", requested: 5, available: null, has_stock_data: false, ok: true })]),
  null);
// an unknown product must not be blocked even if the database called it short
check("…not even when ok is false",
  firstShortage([row({ sku: "x", requested: 5, available: null, has_stock_data: false, ok: false })]),
  null);

// ---- wording -------------------------------------------------------
const partial = row({ sku: "1504023", requested: 3, available: 1, ok: false });
check("the product's name is used when known",
  shortageText(partial, "MAYFAIR დივანი").includes("„MAYFAIR დივანი"), true);
check("both figures are stated",
  shortageText(partial).includes("1") && shortageText(partial).includes("3"), true);
check("the SKU stands in for a missing name",
  shortageText(partial).includes("SKU 1504023"), true);
check("a blank name does not produce empty quotes",
  shortageText(partial, "   ").includes("SKU 1504023"), true);

const none = row({ sku: "1504023", requested: 2, available: 0, ok: false });
check("zero is said in words, not as a figure",
  shortageText(none).includes("მარაგში არ არის"), true);
check("…and never as 0 ცალი", shortageText(none).includes("0 ცალი"), false);
check("null availability reads as none",
  shortageText(row({ available: null, ok: false })).includes("მარაგში არ არის"), true);

// ---- the database's own refusal ------------------------------------
check("the refusal is parsed",
  parseShortage("INSUFFICIENT_STOCK: 1504023 want 3 available 1"),
  { sku: "1504023", requested: 3, available: 1, has_stock_data: true, ok: false });
check("…also when the driver wraps it",
  parseShortage('error: INSUFFICIENT_STOCK: X-1 want 10 available 0 (SQLSTATE P0001)')?.available, 0);
check("another error is not a shortage",
  parseShortage("ITEM_NOT_ORDERABLE"), null);
check("an empty message is not a shortage", parseShortage(""), null);
// the parsed row must drive the same sentence the pre-check would have shown
check("a parsed refusal produces a sentence",
  shortageText(parseShortage("INSUFFICIENT_STOCK: 1504023 want 3 available 1")!, "სკამი")
    .includes("მარაგშია 1 ცალი"), true);

// ---- the basket works out its own shortages (§20) ---------------------
/**
 * The database's check only runs when the checkout form is submitted, so a
 * basket that cannot be filled let the customer type a name, a phone, a city
 * and an address first. This answers the same question in the basket — and it
 * has to answer it the SAME WAY, or the two contradict each other.
 */
const STOCK = {
  FULL: { available: 5, has_data: true },
  THIN: { available: 2, has_data: true },
  EMPTY: { available: 0, has_data: true },
  NODATA: { available: null, has_data: false },
};

check("a basket within stock has no shortages",
  shortagesFor([{ sku: "FULL", quantity: 5 }], STOCK), {});
check("asking for one more than there is, is short",
  shortagesFor([{ sku: "THIN", quantity: 3 }], STOCK),
  { THIN: { sku: "THIN", requested: 3, available: 2, has_stock_data: true, ok: false } });
check("an empty shelf is short",
  shortagesFor([{ sku: "EMPTY", quantity: 1 }], STOCK).EMPTY.available, 0);

// THE RULE THE WHOLE CATALOGUE DEPENDS ON: no row is not a shortage. 1,983
// products have no row and the database accepts an order for every one.
check("a SKU the live source knows nothing about is NEVER short",
  shortagesFor([{ sku: "NODATA", quantity: 99 }], STOCK), {});
check("…nor is one that is not in the answer at all",
  shortagesFor([{ sku: "ABSENT", quantity: 99 }], STOCK), {});

// two lines of one product draw on one shelf, exactly as the database sums them
check("two lines of one SKU are summed, as the database sums them",
  shortagesFor([{ sku: "THIN", quantity: 1 }, { sku: "THIN", quantity: 2 }], STOCK).THIN.requested, 3);
check("…and two lines that together fit are not short",
  shortagesFor([{ sku: "THIN", quantity: 1 }, { sku: "THIN", quantity: 1 }], STOCK), {});

check("only the short SKUs come back",
  Object.keys(shortagesFor(
    [{ sku: "FULL", quantity: 1 }, { sku: "EMPTY", quantity: 1 }, { sku: "THIN", quantity: 9 }],
    STOCK)).sort(), ["EMPTY", "THIN"]);
check("a zero-quantity line asks for nothing",
  shortagesFor([{ sku: "EMPTY", quantity: 0 }], STOCK), {});
check("the rows it produces are the shape the wording expects",
  shortageText(shortagesFor([{ sku: "THIN", quantity: 4 }], STOCK).THIN, "დივანი")
    .includes("მარაგშია 2 ცალი"), true);
check("…and an empty one reads as out of stock, not as zero",
  shortageText(shortagesFor([{ sku: "EMPTY", quantity: 1 }], STOCK).EMPTY, "დივანი")
    .includes("ამჟამად მარაგში არ არის"), true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
