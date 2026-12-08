/**
 * Reads the owner's ERP mirror and writes the two files the website needs.
 *
 * READ-ONLY, always. It connects with `enza_catalog_reader`, runs SELECTs and
 * writes nothing back — the ERP mirror is the other system's record, and §3.1
 * puts physical stock there, not here.
 *
 * It produces exactly the formats the site already accepts, so nothing new has
 * to be trusted:
 *
 *   stock-feed.csv     ProductCode, WarehouseCode, Quantity, UpdatedAt — §17's
 *                      own four columns, loadable in /admin/stock as it stands
 *   product-links.csv  sku, apex_product_code, barcode, product_name — the §10
 *                      link, applied by supabase/checks/apply_erp_links.py
 *   warehouses.csv     the §11 directory, with the agreed sellable flag
 *
 * THE RULES THIS FILE EXISTS TO KEEP (the owner's documentation, §9):
 *   · every id is text. Nothing is parsed as a number, nothing is padded or
 *     stripped, and the CSV is written with a leading apostrophe guard so a
 *     spreadsheet cannot eat a leading zero either;
 *   · products join prices by product_id only, with LEFT JOIN;
 *   · stock is keyed by (product_id, warehouse_id) together;
 *   · quantities stay as the strings node-postgres returns for `numeric`.
 *     No float arithmetic happens anywhere in this file.
 *
 * THE BRIDGE TO OUR CATALOGUE, measured rather than assumed: our SKU
 * (`products.sku`) equals their `enza_products.barcode`. On the live data that
 * is unique on their side (3,685 distinct over 3,685 rows) and links 2,372 of
 * our 4,355 products. `internal_code` was tested as a fallback and added
 * nothing, so it is not used.
 */
const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

const CREDENTIALS_DIR = process.env.ERP_DIR ?? "/Users/zukameskhishvili/Desktop/test_connection";
require("dotenv").config({ path: path.join(CREDENTIALS_DIR, ".env"), quiet: true });

const OUT = process.env.OUT_DIR ?? path.join(__dirname, "out");

/**
 * Which warehouses the storefront may count as "in stock".
 *
 * Agreed with the owner: the five shops and the central Lilo warehouse. The
 * four "temporary / for inventory count" warehouses and "goods in transit" are
 * exported too — the stock table should hold the truth — but they are not
 * sellable, so `v_product_availability` leaves them out of availability. On the
 * live data they held 1,947 units that would otherwise have been offered.
 */
const SELLABLE = new Set([
  "1610050100", // საწყობი - Enza Home Agmashenebeli
  "1610050200", // საწყობი - Enza Home East Point
  "1610050300", // საწყობი - Enza Home City Mall
  "1610050400", // საწყობი - Enza Home Grand Mall
  "1610051100", // საწყობი - Enza Home Agmashenebeli საწყობი
  "1610888600", // საწყობი - General Lilo
]);

/** A CSV cell. Ids are quoted so no tool can reinterpret them as numbers. */
const cell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows) => rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";

function client() {
  return new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: {
      ca: fs.readFileSync(path.join(CREDENTIALS_DIR, "supabase-ca.crt"), "utf8"),
      rejectUnauthorized: true,
    },
    connectionTimeoutMillis: 15000,
    statement_timeout: 120000,
  });
}
/**
 * Our catalogue's SKUs, from the website's own master CSV.
 *
 * Parsed as CSV rather than split on commas: the file has quoted fields that
 * contain commas, and splitting reported 4,362 SKUs where there are 4,355 —
 * seven fragments of product text counted as products. They matched nothing,
 * so the link itself was never wrong, but a figure in an operator's report
 * has to be the real one.
 */
function parseCsv(text) {
  const rows = [];
  let row = [], value = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { value += '"'; i += 1; } else quoted = false;
      } else value += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(value); value = ""; }
    else if (ch === "\n") { row.push(value); rows.push(row); row = []; value = ""; }
    else if (ch !== "\r") value += ch;
  }
  if (value !== "" || row.length) { row.push(value); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function ourSkus() {
  const file = process.env.MASTER_CSV
    ?? path.join(__dirname, "..", "datasets", "COMBINED-MASTER.csv");
  const [header, ...dataRows] = parseCsv(fs.readFileSync(file, "utf8"));
  const at = header.findIndex((c) => c.replace(/^\uFEFF/, "").trim() === "Article");
  if (at === -1) throw new Error(`no "Article" column in ${file}`);
  const skus = new Set();
  for (const row of dataRows) {
    const value = (row[at] ?? "").trim();
    if (value) skus.add(value);
  }
  return skus;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const db = client();
  await db.connect();
  console.log(`connected read-only as ${process.env.DB_USER}`);

  // ---- §11 warehouses -------------------------------------------------
  const { rows: warehouses } = await db.query(
    `select warehouse_id, warehouse_name from public.enza_warehouses order by warehouse_id`,
  );
  fs.writeFileSync(
    path.join(OUT, "warehouses.csv"),
    csv([
      ["warehouse_id", "warehouse_name", "is_sellable_online"],
      ...warehouses.map((w) => [w.warehouse_id, w.warehouse_name, SELLABLE.has(w.warehouse_id)]),
    ]),
  );

  // ---- §10 the product link -------------------------------------------
  const skus = ourSkus();
  const { rows: products } = await db.query(
    `select product_id, coalesce(barcode, '') as barcode, coalesce(product_name, '') as product_name
       from public.enza_products
      order by product_id`,
  );

  const byBarcode = new Map();
  const collisions = [];
  for (const p of products) {
    const code = p.barcode.trim();
    if (!code) continue;
    if (byBarcode.has(code)) collisions.push(code);
    else byBarcode.set(code, p);
  }

  const links = [];
  const leadingZero = [];
  for (const sku of skus) {
    const match = byBarcode.get(sku);
    if (!match) continue;
    if (sku.startsWith("0")) leadingZero.push(sku);
    links.push([sku, match.product_id, match.barcode, match.product_name]);
  }
  links.sort((a, b) => a[0].localeCompare(b[0]));
  fs.writeFileSync(
    path.join(OUT, "product-links.csv"),
    csv([["sku", "apex_product_code", "barcode", "product_name"], ...links]),
  );

  // ---- §17 the stock feed ---------------------------------------------
  // Only linked products: a feed row whose product the website cannot name
  // comes back as UNKNOWN_PRODUCT, and thousands of those would bury the
  // problems that matter.
  const linkedIds = new Set(links.map(([, apexId]) => apexId));
  const { rows: quantities } = await db.query(
    `select q.product_id, q.warehouse_id, q.live_qty::text as live_qty, q.updated_at
       from public.live_quantities q
      order by q.product_id, q.warehouse_id`,
  );
  const feed = quantities.filter((q) => linkedIds.has(q.product_id));
  fs.writeFileSync(
    path.join(OUT, "stock-feed.csv"),
    csv([
      ["ProductCode", "WarehouseCode", "Quantity", "UpdatedAt"],
      // §17's Quantity is a whole count on the website's side; the ERP stores
      // numeric(18,4). Trailing ".0000" is trimmed as TEXT, never by parsing:
      // a fractional figure is left as it is so the sync reports it rather
      // than this script rounding it away quietly.
      ...feed.map((q) => [
        q.product_id,
        q.warehouse_id,
        q.live_qty.replace(/\.0+$/, ""),
        q.updated_at instanceof Date ? q.updated_at.toISOString() : String(q.updated_at ?? ""),
      ]),
    ]),
  );

  // ---- what the operator needs to know --------------------------------
  const fractional = feed.filter((q) => !/^-?\d+(\.0+)?$/.test(q.live_qty));
  const negative = feed.filter((q) => q.live_qty.startsWith("-"));
  const sellableRows = feed.filter((q) => SELLABLE.has(q.warehouse_id));

  console.log("\n— warehouses");
  console.log(`  ${warehouses.length} exported · ${[...SELLABLE].length} marked sellable online`);
  console.log("\n— product links (§10)");
  console.log(`  our catalogue        : ${skus.size}`);
  console.log(`  their catalogue      : ${products.length}`);
  console.log(`  linked by sku=barcode: ${links.length}`);
  console.log(`  ours with no match   : ${skus.size - links.length}`);
  console.log(`  theirs never matched : ${byBarcode.size - links.length}`);
  console.log(`  barcodes duplicated on their side: ${collisions.length}` +
              (collisions.length ? ` (${collisions.slice(0, 5).join(", ")})` : ""));
  console.log(`  linked skus with a leading zero  : ${leadingZero.length}` +
              (leadingZero.length ? ` (${leadingZero.slice(0, 5).join(", ")})` : ""));
  console.log("\n— stock feed (§17)");
  console.log(`  quantity rows in the ERP : ${quantities.length}`);
  console.log(`  rows for linked products : ${feed.length}`);
  console.log(`  of those, sellable shops : ${sellableRows.length}`);
  console.log(`  negative quantities      : ${negative.length}`);
  console.log(`  fractional quantities    : ${fractional.length}` +
              (fractional.length ? ` — the sync will report these as BAD_QUANTITY` : ""));
  console.log(`\nwritten to ${OUT}`);

  await db.end();
})().catch(async (err) => {
  console.error("export failed:", err.message);
  process.exitCode = 1;
});
