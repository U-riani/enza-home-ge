import { readFileSync } from "node:fs";
import {
  NOTE_HEADER, SAMPLE_ID, TEMPLATE_PERMISSION, TEMPLATES, isSampleIdentifier,
  templateSheet,
  type TemplateKind,
} from "@/lib/import/templates";
import { databaseImportMessage, excelColumn, WorkbookCellError, locateMasterError, previewRowMessage } from "@/lib/import/master-import-errors";
import { parseProductFamilyWorkbook,productFamilyTemplateSheets,localProductFamilyTemplateSheets,localSimpleProductTemplateSheets,secondaryProductTemplateSheets } from "@/lib/import/product-family-workbook";
import { groupMasterRows } from "@/lib/import/master-compositions";
import { parseProductMasterSheet } from "@/lib/import/productMaster";
import { parsePriceSheet } from "@/lib/import/price";
import { parseStockFeedSheet } from "@/lib/import/stockFeed";
import { parseBulkSheet } from "@/lib/bulk-import";
import { parsePhotoSheet } from "@/lib/photo-import";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * The Excel samples the panel hands out, read back by the parsers that have to
 * read them (owner's request, 2026-11-21).
 *
 * 🔴 THIS IS THE WHOLE POINT OF GENERATING THE TEMPLATES. The Product Master
 * sample used to be a binary in `public/` with nothing connecting its headers
 * to `MASTER_FIELDS`: a renamed alias would have left the owner's staff filling
 * in a sheet the importer no longer understood, and no test could have caught
 * it, because nothing reads a `.xlsx` in the repository. Here every sample is
 * built by `templateSheet()` and run through the REAL parser, so a header that
 * stops resolving fails here instead of on someone's upload.
 *
 * Two things are asserted for each one: every declared column resolves to the
 * meaning it was declared for, and the filled-in example row is REFUSED — the
 * Product Master import creates a product for an identifier it does not know,
 * so a sample row left in the file would invent one.
 */

/** A sheet with the sample row's identifier replaced by a real-looking one. */
function withRealId(kind: TemplateKind, id: string): string[][] {
  const rows = templateSheet(kind).map((r) => [...r]);
  rows[1][0] = id;
  return rows;
}

// ---------------------------------------------------------------- the sentinel
check("the sample row's identifier is the sentinel every parser refuses",
  [SAMPLE_ID, isSampleIdentifier(SAMPLE_ID)], ["ნიმუში", true]);

check("the sample identifier is recognised whatever its case or padding",
  ["ნიმუში", " ნიმუში ", "SAMPLE", "Sample", "example", "sample-sku"]
    .map(isSampleIdentifier),
  [true, true, true, true, true, true]);

check("a real article is not a sample",
  ["1249754", "01249754", "APX-0001", "", "ნიმუშები"].map(isSampleIdentifier),
  [false, false, false, false, false]);

// -------------------------------------------------------- shape of every sheet
for (const kind of Object.keys(TEMPLATES) as TemplateKind[]) {
  const rows = templateSheet(kind);
  const t = TEMPLATES[kind];
  check(`${kind}: two rows — headers and one example`, rows.length, 2);
  check(`${kind}: every column is filled in the example`,
    rows[1].filter((c) => String(c).trim() === "").length, 0);
  check(`${kind}: the note column is last`,
    [rows[0].at(-1), rows[0].length], [NOTE_HEADER, t.columns.length + 1]);
  check(`${kind}: the example carries the sample identifier`,
    isSampleIdentifier(rows[1][0]), true);
  check(`${kind}: no header is repeated`,
    new Set(rows[0]).size, rows[0].length);
  /**
   * Excel's own rules for a sheet's name: at most 31 characters, and none of
   * `[ ] : * ? / \`. A name that breaks either makes the download throw in
   * the browser and fall back to CSV — silently, since the fallback is there
   * for a CDN that cannot be reached. VERIFIED in a real browser that all five
   * sheets write and read back byte-identically through SheetJS 0.18.5.
   */
  check(`${kind}: the sheet name is one Excel accepts`,
    [t.sheetName.length <= 31, /[[\]:*?/\\]/.test(t.sheetName)], [true, false]);
  check(`${kind}: the download is named as a workbook`,
    t.fileName.endsWith(".xlsx"), true);
}

// --------------------------------------------------- 1. Product Master
{
  const parsed = parseProductMasterSheet(templateSheet("product-master"));
  check("product master: the header row is row 1", parsed.headerRow, 1);
  check("product master: the file is recognised", parsed.missingRequired, false);
  check("product master: the sample row is refused, not staged",
    [parsed.rows.length, parsed.skipped], [0, 1]);
  check("product master: every declared column is mapped",
    Object.keys(parsed.mapping).length, TEMPLATES["product-master"].columns.length);
  check("product master: the note column claims no meaning",
    Object.values(parsed.mapping).includes(NOTE_HEADER), false);

  // the same sheet with a real identifier must read cleanly, or the sample is
  // teaching a format the importer cannot use
  const real = parseProductMasterSheet(withRealId("product-master", "1249754"));
  check("product master: the example's shape parses with a real article",
    real.rows.length, 1);
  const row = real.rows[0];
  check("product master: the example's values land in the right fields",
    [row.barcode, row.artic, row.groupingCode, row.category, row.subcategories, row.isVisible, row.isActive],
    ["1249754", "ART-001", "GROUP-001", "bedroom", ["beds"], false, true]);
  check("product master: component fields mapped", [row.componentBarcode,row.componentQuantity],["ERP-BARCODE-001","1"]);
  check("product master: expanded template values map correctly",
    [row.nameEn,row.subtitleEn,row.descriptionEn,row.colourEn,row.collection,row.size,row.variantGroup,row.badge,row.badgeEn],
    ["SOMNI headboard","Grey velvet","Upholstered headboard for a 160 cm bed.","Grey","SOMNI","160x10x120 cm","somni-headboard","ახალი","New"]);
  check("product master: the text columns are read",
    [row.name !== null, row.subtitle !== null, row.description !== null,
     row.brand, row.material, row.colour !== null, row.barcode,
     row.seoTitle !== null, row.seoDescription !== null],
    [true, true, true, "Enza Home", "ხე / ხავერდი", true, "1249754", true, true]);
}

// --------------------------------------------------- 2. the full import
{
  const parsed = parseBulkSheet(templateSheet("bulk"));
  check("full import: the sample row is refused",
    [parsed.rows.length, parsed.problems.length], [0, 0]);
  check("full import: every declared meaning is found",
    parsed.columns.length > 0, true);

  const real = parseBulkSheet(withRealId("bulk", "1249754"));
  check("full import: the example's shape parses with a real article",
    real.rows.length, 1);
  const row = real.rows[0];
  check("full import: price and old price are not confused",
    [row.price, row.oldPrice], [1299, 1599]);
  check("full import: the photograph and the text fields are read",
    [row.photo, row.fields.name_ka !== undefined, row.fields.colour_ka,
     row.fields.size, row.fields.badge_ka],
    ["https://example.com/somni-160.jpg", true, "ნაცრისფერი", "160x10x120 სმ", "ახალი"]);
  check("full import: the note column is not read as a field",
    Object.values(row.fields).includes(
      "ეს სტრიქონი ნიმუშია — ჩაანაცვლეთ თქვენი მონაცემებით ან წაშალეთ."), false);
}

// --------------------------------------------------- 3. prices
{
  const known = new Set(["1249754"]);
  const parsed = parsePriceSheet(templateSheet("pricing"), "ნიმუში.xlsx", known);
  check("prices: the sample row is not even counted",
    [parsed.records.length, parsed.counts.rows, parsed.issues.length], [0, 0, 0]);
  check("prices: a file of nothing but the sample is refused as empty",
    parsed.rejected, true);
  check("prices: the old-price column was recognised", parsed.hasOldPrice, true);

  const real = parsePriceSheet(withRealId("pricing", "1249754"), "ფასები.xlsx", known);
  check("prices: the example's shape publishes one price",
    [real.rejected, real.records.length], [false, 1]);
  check("prices: the discounted figure is the price, the original the old one",
    [real.records[0].price, real.records[0].oldPrice], [1299, 1599]);
  check("prices: nothing is flagged for review", real.suspects.length, 0);
}

// --------------------------------------------------- 4. the APEX stock feed
{
  const parsed = parseStockFeedSheet(templateSheet("stock-feed"));
  check("stock feed: the header row is row 1", parsed.headerRow, 1);
  check("stock feed: the file is recognised as a feed", parsed.missingRequired, false);
  check("stock feed: the warehouse column is seen", parsed.hasWarehouseColumn, true);
  check("stock feed: the sample row is refused",
    [parsed.rows.length, parsed.skipped], [0, 1]);
  check("stock feed: all four §17 columns are mapped",
    Object.keys(parsed.mapping).sort(),
    ["product_code", "quantity", "updated_at", "warehouse_code"]);

  const real = parseStockFeedSheet(withRealId("stock-feed", "APX-0001"));
  check("stock feed: the example's shape parses with a real code",
    real.rows.length, 1);
  check("stock feed: the quantity is read as a whole number",
    [real.rows[0].product_code, real.rows[0].warehouse_code, real.rows[0].quantity],
    ["APX-0001", "WH-01", 12]);
}

// --------------------------------------------------- 5. photographs
{
  const parsed = parsePhotoSheet(templateSheet("photos"));
  check("photos: the sample row is refused",
    [parsed.rows.length, parsed.problems.length], [0, 0]);

  const real = parsePhotoSheet(withRealId("photos", "1249754"));
  check("photos: the example's shape parses with a real article",
    real.rows.length, 1);
  check("photos: the identifier and the address are read",
    [real.rows[0].sku, real.rows[0].url],
    ["1249754", "https://example.com/somni-160.jpg"]);
  check("photos: the example's address is not reported as a sharing link",
    real.problems.length, 0);
}

// ------------------------------------------------ who may be handed a sample
/**
 * The route builds five different files and reads the permission out of a
 * map, which `tests/admin-guards.sh` allows only because this asserts it.
 *
 * Each sample is gated by the permission of the import it describes — read
 * out of the route that actually consumes that file, not copied, so renaming
 * a permission on the import fails here rather than quietly handing the
 * sample to somebody who cannot use it.
 */
{
  const CONSUMER: Record<TemplateKind, string> = {
    "product-master": "src/app/api/admin/master/apply/route.ts",
    bulk: "src/app/api/admin/bulk/route.ts",
    pricing: "src/app/api/admin/[dataset]/publish/route.ts",
    "stock-feed": "src/app/api/admin/stock/sync/route.ts",
    photos: "src/app/api/admin/products/photos/route.ts",
  };
  for (const kind of Object.keys(TEMPLATES) as TemplateKind[]) {
    const source = readFileSync(CONSUMER[kind], "utf8");
    const asked = /requirePermission\("([a-z.]+)"\)/.exec(source)?.[1];
    check(`${kind}: the sample asks for the permission its import asks for`,
      TEMPLATE_PERMISSION[kind], asked);
  }
  check("every template kind has a permission",
    Object.keys(TEMPLATE_PERMISSION).sort(), Object.keys(TEMPLATES).sort());

  const route = readFileSync("src/app/api/admin/templates/route.ts", "utf8");
  check("the route builds the workbook with the project's own writer, not a CDN",
    route.includes("xlsxFile(") && !route.includes("cdn"), true);
  check("…and sends it as an Excel attachment",
    /Content-Disposition.*\.xlsx/.test(route), true);
}

{
  const sheets=productFamilyTemplateSheets().map(s=>({name:s.name,sheet:[s.headers,...s.rows]}));
  check("family workbook: untouched examples cannot import",parseProductFamilyWorkbook(sheets).rows.length,0);
  const real=sheets.map(s=>({name:s.name,sheet:s.sheet.map(r=>r.map(x=>x.replace(/^EXAMPLE-/,"TEST-")))}));
  const rows=groupMasterRows(parseProductFamilyWorkbook(real).rows);
  check("family workbook: three sellable variants, two families", [rows.length,new Set(rows.map(r=>r.variantGroup)).size],[3,2]);
  check("family workbook: quantities",[rows[0].components.length,rows[2].components[1].required_quantity],[2,4]);
}
{
  const sheets=()=>productFamilyTemplateSheets().map(s=>({name:s.name,sheet:[s.headers,...s.rows].map(r=>r.map(x=>x.replace(/^EXAMPLE-/,"TEST-")))}));
  const issue=(edit:(s:ReturnType<typeof sheets>)=>void)=>{
    const s=sheets();edit(s);
    try{parseProductFamilyWorkbook(s);return "NO ERROR";}catch(e){return e instanceof WorkbookCellError?e.cell.sheet+"!"+excelColumn(e.cell.column)+e.cell.row:String(e);}
  };
  check("blank barcode after blank row retains physical address",issue(s=>{s[1].sheet.splice(2,0,[]);s[1].sheet[3][0]="";}),"Variants!A4");
  check("missing family points to family column",issue(s=>{s[1].sheet[2][1]="";}),"Variants!B3");
  check("duplicate barcode points to repeated cell",issue(s=>{s[1].sheet[2][0]=s[1].sheet[1][0];}),"Variants!A3");
  check("wrong family points to referencing cell",issue(s=>{s[1].sheet[2][1]="UNKNOWN";}),"Variants!B3");
  check("bad quantity points to Components",issue(s=>{s[2].sheet[4][2]="1.5";}),"Components!C5");
  check("missing component points to Components",issue(s=>{s[2].sheet[3][1]="";}),"Components!B4");
  check("unknown header reports original column",issue(s=>{s[1].sheet[0].push("Oops");}),"Variants!K1");
  check("reordered columns retain physical address",issue(s=>{for(const r of s[1].sheet){[r[0],r[1]]=[r[1],r[0]];}s[1].sheet[2][1]="";}),"Variants!B3");
  check("oversized variant size reports cell",issue(s=>{s[1].sheet[2][6]="x".repeat(121);}),"Variants!G3");
  check("Excel column beyond Z",excelColumn(26),"AA");
  const parsed=parseProductFamilyWorkbook(sheets());
  const row=parsed.rows[1];
  check("ERP rejection maps to real component cell",databaseImportMessage(JSON.stringify({message:`ERP_COMPONENT_NOT_VERIFIED: component ${row.componentBarcode} for variant ${row.barcode} (missing, ambiguous or absent in ERP)`}),parsed).startsWith("Components!B3"),true);
  check("category error points to Products",previewRowMessage(parsed,row.rowNumber,"კატეგორია ვერ მოიძებნა: bad").startsWith("Products!G2"),true);
  check("shared name maps to Products",locateMasterError(parsed,row.rowNumber,"name","test").startsWith("Products!B2"),true);
  check("variant barcode maps to Variants even for second component",locateMasterError(parsed,row.rowNumber,"barcode","test").startsWith("Variants!A2"),true);
}
{
  const sheets=localProductFamilyTemplateSheets().map(s=>({name:s.name,sheet:[s.headers,...s.rows]}));
  const parsed=parseProductFamilyWorkbook(sheets);
  const rows=groupMasterRows(parsed.rows);
  check("local template parses directly without editing",parsed.rows.length,4);
  check("local template contains two families and three variants",[new Set(rows.map(r=>r.variantGroup)).size,rows.length],[2,3]);
  check("local template uses verified physical component barcodes",rows.flatMap(r=>r.components.map(c=>c.barcode)),["1369551","1369552","1492285","1492319"]);
  check("local template variants are hidden and use separate test codes",rows.every(r=>r.isVisible===false&&r.barcode?.startsWith("TEST-TEMPLATE-")&&!r.artic),true);
  check("local template bed composition has two components",rows[2].components.map(c=>c.required_quantity),[1,1]);
}
{
 const sheets=localSimpleProductTemplateSheets().map(s=>({name:s.name,sheet:[s.headers,...s.rows]}));
 const rows=groupMasterRows(parseProductFamilyWorkbook(sheets).rows);
 check("simple local workbook: one sheet, three variants, four components",[sheets.length,rows.length,rows.flatMap(r=>r.components).length],[1,3,4]);
 check("simple local workbook: actual ERP barcodes",rows.flatMap(r=>r.components.map(c=>c.barcode)),["1369551","1369552","1492285","1492319"]);
}
{
 const sheets=secondaryProductTemplateSheets().map(s=>({name:s.name,sheet:[s.headers,...s.rows]}));
 check("secondary reference samples are skipped",parseProductFamilyWorkbook(sheets).rows.length,0);
 const real=sheets.map(s=>({name:s.name,sheet:s.sheet.map(r=>r.map(x=>x.replace(/^EXAMPLE-/,"ACTUAL-")))}));
 const parsed=parseProductFamilyWorkbook(real),rows=groupMasterRows(parsed.rows);
 check("secondary format: one row per variant and no explicit parts",[rows.length,rows.every(r=>r.secondaryCode===r.groupingCode&&!r.components.length)],[3,true]);
 check("secondary error points to exact cell",databaseImportMessage(JSON.stringify({message:"ERP_SECONDARY_INVALID: row 3: No ERP components found for Secondary Code"}),parsed).startsWith("Product Master!G3"),true);
}
console.log(`\nimport-templates: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
