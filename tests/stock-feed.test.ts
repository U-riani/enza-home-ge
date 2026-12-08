import { parseQuantity, parseStockFeedSheet } from "@/lib/import/stockFeed";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- the quantity cell, where a misread becomes wrong stock -----------
check("a whole number", parseQuantity("5"), 5);
check("zero is a real figure, not a blank", parseQuantity("0"), 0);
check("a number, not a string", parseQuantity(12), 12);
check("5.0 is five", parseQuantity("5.0"), 5);
check("a comma decimal is understood", parseQuantity("5,0"), 5);
check("spaces and non-breaking spaces survive", parseQuantity(" 1 200 "), 1200);
check("a fraction is refused, never rounded", parseQuantity("5.4"), null);
check("a comma fraction is refused too", parseQuantity("5,4"), null);
check("a negative count is refused", parseQuantity("-3"), null);
check("an empty cell is not zero", parseQuantity(""), null);
check("a dash is not zero", parseQuantity("—"), null);
check("text is refused", parseQuantity("in stock"), null);
check("a formula error is refused", parseQuantity("#N/A"), null);
check("an absurd figure is refused", parseQuantity("1000000000"), null);

// ---- a feed the way an ERP actually exports one -----------------------
const sheet = [
  ["ENZA HOME — APEX STOCK EXPORT", "", "", ""],
  ["", "", "", ""],
  ["ProductCode", "WarehouseCode", "Quantity", "UpdatedAt"],
  ["10000543", "C01", "5", "2026-10-15 05:00"],
  ["  10000544  ", " C01 ", " 2 ", "2026-10-15 05:00"],
  ["", "", "", ""],
  ["10000545", "C02", "0", "2026-10-15 05:00"],
  ["10000546", "C02", "n/a", "2026-10-15 05:00"],
];

const parsed = parseStockFeedSheet(sheet);
check("the header is found below the title rows", parsed.headerRow, 3);
check("all four columns map", Object.keys(parsed.mapping).sort(),
  ["product_code", "quantity", "updated_at", "warehouse_code"].sort());
check("the warehouse column is present", parsed.hasWarehouseColumn, true);
check("blank lines are skipped, not failed", parsed.rows.length, 4);
check("…and counted", parsed.skipped, 1);
check("codes are trimmed", [parsed.rows[1].product_code, parsed.rows[1].warehouse_code],
  ["10000544", "C01"]);
check("quantity is trimmed and read", parsed.rows[1].quantity, 2);
check("a zero quantity is kept — it means the shelf is empty",
  parsed.rows[2].quantity, 0);
check("an unreadable quantity becomes null for the database to report",
  parsed.rows[3].quantity, null);
check("UpdatedAt is carried through", parsed.rows[0].updated_at, "2026-10-15 05:00");
check("row numbers point at the spreadsheet line",
  parsed.rows.map((r) => r.rowNumber), [4, 5, 7, 8]);

// a code is never normalised the way a SKU is: the APEX code is whatever APEX
// says it is, and stripping a leading zero would join to the wrong product
check("a leading zero in an APEX code is left alone",
  parseStockFeedSheet([["ProductCode", "Quantity"], ["0100", "1"]]).rows[0].product_code,
  "0100");

// ---- a single-warehouse export is a feed, not an error ----------------
const single = parseStockFeedSheet([
  ["პროდუქტის კოდი", "რაოდენობა"],
  ["10000543", "7"],
]);
check("Georgian headers map", single.rows[0].quantity, 7);
check("no warehouse column is reported, not refused", single.hasWarehouseColumn, false);
check("…and the file is still usable", single.missingRequired, false);

// ---- a file that is not a stock feed at all ---------------------------
const notAFeed = parseStockFeedSheet([["დასახელება", "ფასი"], ["სკამი", "100"]]);
check("a price list is not a stock feed", notAFeed.missingRequired, true);
check("…and yields no rows", notAFeed.rows.length, 0);
const noQuantity = parseStockFeedSheet([["ProductCode", "WarehouseCode"], ["1", "C01"]]);
check("codes with no quantity column are refused", noQuantity.missingRequired, true);

// ---- the Turkish/English export of the same file ---------------------
const turkish = parseStockFeedSheet([
  ["Ürün Kodu", "Depo Kodu", "Miktar"],
  ["10000543", "C01", "3"],
]);
check("Turkish headers map", turkish.rows[0].quantity, 3);
check("…with the warehouse", turkish.rows[0].warehouse_code, "C01");

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
