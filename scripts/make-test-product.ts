/**
 * Builds the Product Master test workbook.
 *
 * The headers are taken FROM `TEMPLATES["product-master"]`, not typed out
 * here: that table asserts every header against the parser's own alias list at
 * module load, so a column the importer no longer understands cannot reach
 * this file. The rows are then read back through the REAL parser before the
 * file is written, and the file is written with the panel's own xlsx writer.
 */
import { writeFileSync } from "node:fs";
import { xlsxFile } from "@/lib/xlsx";
import { TEMPLATES } from "@/lib/import/templates";
import { parseProductMasterSheet } from "@/lib/import/productMaster";

const headers = TEMPLATES["product-master"].columns.map((c) => c.header);

type Row = Record<string, string>;

const FULL: Row = {
  "შტრიხკოდი": "TEST-NEW-001",
  "არტიკული": "000123",
  "დაჯგუფების კოდი": "TEST-GROUP-001",
  "დასახელება": "TEST სატესტო საწოლის თავი 160 სმ",
  "ქვესათაური": "სატესტო ქვესათაური — ნაცრისფერი",
  "აღწერა": "ეს სატესტო პროდუქტია იმპორტის შესამოწმებლად. დამალული იქმნება და საიტზე არ ჩანს.",
  "ბრენდი": "Enza Home",
  "მასალა": "ხე / ხავერდი",
  "ფერი": "ნაცრისფერი",
  "კატეგორია": "bedroom",
  "ქვეკატეგორია": "beds; nightstands",
  "SEO სათაური": "სატესტო პროდუქტი | ენზა ჰოუმი",
  "SEO აღწერა": "სატესტო ჩანაწერი — არ გამოქვეყნდეს.",
  "ხილული": "არა",
  "აქტიური": "დიახ",
};

/** Barcode and name are required for a new product; other fields are optional. */
const MINIMAL: Row = {
  "შტრიხკოდი": "TEST-NEW-002",
  "დასახელება": "TEST მინიმალური სტრიქონი",
};

/** Duplicate barcode: the upload must reject this workbook before staging. */
const DUPLICATE: Row = {
  "შტრიხკოდი": "TEST-NEW-001",
  "დასახელება": "TEST გამეორებული სტრიქონი — არ უნდა ჩაიწეროს",
};

/** A category slug that does not exist — the preview must refuse the row. */
const BAD_CATEGORY: Row = {
  "შტრიხკოდი": "TEST-NEW-003",
  "დასახელება": "TEST არასწორი კატეგორია",
  "კატეგორია": "no-such-category",
};

const toGrid = (rows: Row[]) => rows.map((r) => headers.map((h) => r[h] ?? ""));
// Validate every fixture, but keep negative cases out of the normal workbook.
const grid = toGrid([FULL, MINIMAL, DUPLICATE, BAD_CATEGORY]);

// ---------------------------------------------------------------- the parser
const parsed = parseProductMasterSheet([headers, ...grid]);
let failed = 0;
const ok = (what: string, cond: boolean) => {
  if (!cond) { failed += 1; console.log(`FAIL  ${what}`); } else console.log(`ok    ${what}`);
};

ok("header row found", !parsed.missingRequired && parsed.headerRow === 1);
ok("every template column resolved", Object.keys(parsed.mapping).length === headers.length);
ok("four rows parsed, nothing skipped", parsed.rows.length === 4 && parsed.skipped === 0);

const [a, b, c, d] = parsed.rows;
ok("row 1 barcode", a.barcode === "TEST-NEW-001");
ok("row 1 name", a.name === "TEST სატესტო საწოლის თავი 160 სმ");
ok("row 1 category", a.category === "bedroom");
ok("row 1 subcategories split", JSON.stringify(a.subcategories) === '["beds","nightstands"]');
ok("row 1 „არა\" read as hidden", a.isVisible === false);
ok("row 1 „დიახ\" read as active", a.isActive === true);
ok("row 1 independent Artic and grouping code; leading zeros preserved", a.artic === "000123" && a.groupingCode === "TEST-GROUP-001");
ok("row 2 carries only barcode and name", b.barcode === "TEST-NEW-002" && b.category === null
  && b.artic === null && b.groupingCode === null && b.isVisible === null);
ok("row 3 repeats row 1 barcode", c.barcode === "TEST-NEW-001");
ok("row 4 names a category that is not a real slug", d.category === "no-such-category");
ok("no row is read as a sample row", parsed.rows.every((r) => r.barcode !== "ნიმუში"));

if (failed > 0) { console.log(`\n${failed} FAILED — file not written`); process.exit(1); }

// ----------------------------------------------------------------- the file
const args = process.argv.slice(2);
const flags = args.filter(arg => arg.startsWith("--"));
const outputs = args.filter(arg => !arg.startsWith("--"));
if (flags.length > 1 || outputs.length > 1 || flags.some(flag => !["--duplicate", "--bad-category"].includes(flag))) {
  throw new Error("Usage: make-test-product.ts [output.xlsx] [--duplicate | --bad-category]");
}
const mode = flags[0];
const outputGrid = toGrid(mode === "--duplicate" ? [FULL, DUPLICATE] : mode === "--bad-category" ? [BAD_CATEGORY] : [FULL, MINIMAL]);
const bytes = xlsxFile([{ name: "Product Master", headers, rows: outputGrid }]);
const out = outputs[0] ?? (mode === "--duplicate" ? "test-duplicate-barcode.xlsx" : mode === "--bad-category" ? "test-bad-category.xlsx" : "test-new-product.xlsx");
writeFileSync(out, bytes);
console.log(`\nwrote ${out} — ${bytes.length} bytes, ${outputGrid.length} rows, ${headers.length} columns`);

