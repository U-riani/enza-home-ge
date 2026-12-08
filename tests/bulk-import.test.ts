import {
  BULK_ROW_LIMIT, changesFor, mergePrices, parseBulkSheet, resolveColumns,
  type BulkRow, type Current, type PriceIn,
} from "@/lib/bulk-import";
import { OVERRIDE_MAX } from "@/lib/overrides";

/**
 * One file that updates products, prices and photographs (owner's request,
 * 2026-11-15).
 *
 * The rules that protect the catalogue, and why each one is tested:
 *
 *   · 🔴 „ფასი" is contained in „ძველი ფასი". A loose column match finds the
 *     old-price column for both and publishes last season's figure as this
 *     season's price — on every row of the file, silently;
 *   · an empty cell means „leave it", never „clear it". A file exported from
 *     the panel and edited in one column would otherwise wipe the rest;
 *   · a name identifies a row only when the file has no SKU column, and then
 *     it is not also a rename — renaming by the only thing that finds the row
 *     would lose the row.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- 🔴 the column that would publish the wrong price ------------------
const cols = resolveColumns(["SKU", "ფასი", "ძველი ფასი", "ფოტო"]);
check("each column is claimed once, by its own meaning",
  [cols.sku, cols.price, cols.oldPrice, cols.photo], [0, 1, 2, 3]);
check("the order in the sheet does not matter",
  (() => { const c = resolveColumns(["ძველი ფასი", "ფოტო", "SKU", "ფასი"]);
    return [c.sku, c.price, c.oldPrice, c.photo]; })(), [2, 3, 0, 1]);
check("🔴 a sheet with only an old-price column does not fill the price from it",
  resolveColumns(["SKU", "ძველი ფასი"]).price, undefined);
check("a header with extra words still resolves",
  (() => { const c = resolveColumns(["პროდუქტის კოდი (SKU)", "ახალი ფასი ₾", "ფოტოს ბმული"]);
    return [c.sku !== undefined, c.price !== undefined, c.photo !== undefined]; })(),
  [true, true, true]);
check("ფერი and ზომა are their own columns",
  (() => { const c = resolveColumns(["SKU", "ფერი", "ზომა"]);
    return [c.colour_ka, c.size]; })(), [1, 2]);

// ---- reading the sheet ------------------------------------------------
const head = ["SKU", "დასახელება", "აღწერა", "ფასი", "ძველი ფასი", "ფოტო"];
const sheet = (...rows: unknown[][]) => [head, ...rows] as (string | number)[][];

check("a full row is read",
  parseBulkSheet(sheet(["1001", "ენრიკი", "რბილი", "1299", "1599",
                        "https://cdn.x/a.jpg"])).rows[0],
  { row: 2, sku: "1001", name: "ენრიკი",
    fields: { name_ka: "ენრიკი", description_ka: "რბილი" },
    price: 1299, oldPrice: 1599, photo: "https://cdn.x/a.jpg" });

check("🔴 an empty cell changes nothing",
  parseBulkSheet(sheet(["1001", "", "", "1299", "", ""])).rows[0],
  { row: 2, sku: "1001", name: "", fields: {}, price: 1299, oldPrice: null, photo: "" });

check("a price with a currency sign and a comma is still a number",
  parseBulkSheet(sheet(["1001", "", "", "1 299,50 ₾", "", ""])).rows[0].price, 1299.5);
check("a price that is not a number is a reported problem",
  parseBulkSheet(sheet(["1001", "", "", "ასე", "", ""])).problems[0].message.includes("რიცხვი არ არის"),
  true);
check("a price of zero is refused",
  parseBulkSheet(sheet(["1001", "", "", "0", "", ""])).problems.length, 1);
check("a Google Drive photo link is refused with its reason",
  parseBulkSheet(sheet(["1001", "", "", "", "", "https://drive.google.com/file/d/a/view"]))
    .problems[0].message.includes("Drive"), true);
check("the same product twice is refused",
  parseBulkSheet(sheet(["1001", "", "", "1", "", ""], ["1001", "", "", "2", "", ""]))
    .problems[0].message, "ეს პროდუქტი ფაილში უკვე იყო.");
check("a blank line is skipped silently",
  parseBulkSheet(sheet(["", "", "", "", "", ""], ["1001", "", "", "5", "", ""])).rows.length, 1);
check("a row with no identity is reported",
  parseBulkSheet(sheet(["", "", "რამე", "", "", ""])).problems[0].message, "არც SKU, არც დასახელება.");

// ---- 🔴 identity by name ----------------------------------------------
const byNameSheet = [["დასახელება", "ფასი"], ["ენრიკი", "1299"]] as (string|number)[][];
const byName = parseBulkSheet(byNameSheet);
check("a file with no SKU column identifies by name", byName.byName, true);
check("🔴 …and does not also rename the product", byName.rows[0].fields, {});
check("…while a file WITH a SKU column treats the name as a rename",
  parseBulkSheet(sheet(["1001", "ახალი სახელი", "", "", "", ""])).rows[0].fields,
  { name_ka: "ახალი სახელი" });

// ---- a file that cannot be used --------------------------------------
check("a sheet with no usable header says what is missing",
  parseBulkSheet([["რამე", "სხვა"], ["a", "b"]]).problems[0].message.includes("სათაურების"), true);
check("a sheet with only an identifier changes nothing and is refused",
  parseBulkSheet([["SKU"], ["1001"]]).rows.length, 0);

// ---- what would change ------------------------------------------------
const now: Current = {
  sku: "1001", name: "ენრიკი",
  fields: { name_ka: "ენრიკი", description_ka: "ძველი აღწერა" },
  price: 1299, oldPrice: null, photo: "https://cdn.x/old.jpg",
};
const row = (over: Partial<BulkRow>): BulkRow =>
  ({ row: 2, sku: "1001", name: "", fields: {}, price: null, oldPrice: null, photo: "", ...over });

check("a row identical to the product changes nothing",
  changesFor(row({ fields: { name_ka: "ენრიკი" }, price: 1299 }), now), []);
check("a changed field is listed with both sides",
  changesFor(row({ fields: { description_ka: "ახალი" } }), now),
  [{ field: "description_ka", from: "ძველი აღწერა", to: "ახალი" }]);
check("a new price is listed",
  changesFor(row({ price: 999 }), now),
  [{ field: "price", from: "1299", to: "999" }]);
check("a new photo is listed",
  changesFor(row({ photo: "https://cdn.x/new.jpg" }), now).map((c) => c.field), ["photo"]);
check("several changes on one row are all listed",
  changesFor(row({ fields: { size: "160x200" }, price: 999, photo: "https://cdn.x/n.jpg" }), now)
    .map((c) => c.field), ["size", "price", "photo"]);
check("whitespace alone is not a change",
  changesFor(row({ fields: { name_ka: "  ენრიკი  " } }), now), []);

// ---- 🔴 the merge that keeps 1,100 products priced --------------------
/**
 * `activate_price_version` flips which version the shop reads; it does not
 * merge. A version built from the file's rows alone unprices every product
 * the file does not mention. There is no safe way to discover that at
 * runtime — the only way to find out would be to publish it — so the rule is
 * pinned here.
 */
const active: PriceIn[] = [
  { sku: "A", price: 100, oldPrice: 150 },
  { sku: "B", price: 200, oldPrice: null },
  { sku: "C", price: 300, oldPrice: 399 },
];
const merged = (w: { sku: string; price: number | null; oldPrice: number | null }[]) =>
  mergePrices(active, w).sort((x, y) => x.sku.localeCompare(y.sku));

check("🔴 a file with one row still publishes every other price",
  merged([{ sku: "B", price: 180, oldPrice: null }]),
  [{ sku: "A", price: 100, oldPrice: 150 },
   { sku: "B", price: 180, oldPrice: null },
   { sku: "C", price: 300, oldPrice: 399 }]);
check("a product the file does not mention is untouched, old price included",
  merged([{ sku: "B", price: 180, oldPrice: null }])[2], { sku: "C", price: 300, oldPrice: 399 });
check("🔴 a price-only row keeps the old price it already had",
  merged([{ sku: "A", price: 90, oldPrice: null }])[0], { sku: "A", price: 90, oldPrice: 150 });
check("…and a row that states one replaces it",
  merged([{ sku: "A", price: 90, oldPrice: 120 }])[0], { sku: "A", price: 90, oldPrice: 120 });
check("a product not in the active list is added",
  merged([{ sku: "D", price: 50, oldPrice: null }]).length, 4);
check("a row with no price cannot unprice a product",
  merged([{ sku: "A", price: null, oldPrice: 999 }])[0], { sku: "A", price: 100, oldPrice: 150 });
check("a zero or negative price is refused, not published",
  [merged([{ sku: "A", price: 0, oldPrice: null }])[0].price,
   merged([{ sku: "A", price: -5, oldPrice: null }])[0].price], [100, 100]);
check("an empty file changes nothing", mergePrices(active, []).length, active.length);
check("an empty active list still publishes the file's rows",
  mergePrices([], [{ sku: "Z", price: 10, oldPrice: null }]), [{ sku: "Z", price: 10, oldPrice: null }]);

// ---- 🔴 a correction longer than the store accepts --------------------
/**
 * `cleanOverrideMap` drops an override over `OVERRIDE_MAX` when it is READ.
 * Before the audit of 2026-11-18 the import stored one anyway, reported
 * „changed", and the site went on showing the old text — a success message
 * for something that never happened. It is refused at the row now.
 */
check("a correction past the limit is refused with its length",
  parseBulkSheet(sheet(["1001", "", "ა".repeat(OVERRIDE_MAX + 1), "", "", ""]))
    .problems[0].message.includes(String(OVERRIDE_MAX + 1)), true);
check("…and the row is not offered as a change",
  parseBulkSheet(sheet(["1001", "", "ა".repeat(OVERRIDE_MAX + 1), "", "", ""])).rows, []);
check("a correction exactly at the limit is accepted",
  parseBulkSheet(sheet(["1001", "", "ა".repeat(OVERRIDE_MAX), "", "", ""])).rows.length, 1);
check("the rest of the file still imports",
  parseBulkSheet(sheet(
    ["1001", "", "ა".repeat(OVERRIDE_MAX + 1), "", "", ""],
    ["1002", "", "მოკლე", "", "", ""],
  )).rows.map((r) => r.sku), ["1002"]);

// ---- the ceiling ------------------------------------------------------
const huge = parseBulkSheet(sheet(
  ...Array.from({ length: BULK_ROW_LIMIT + 5 }, (_, i) => [String(i + 1), "", "", "9", "", ""]),
));
check("a file past the ceiling stops and says so", huge.rows.length, BULK_ROW_LIMIT);
check("…rather than truncating in silence",
  huge.problems.at(-1)!.message.includes(String(BULK_ROW_LIMIT)), true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
