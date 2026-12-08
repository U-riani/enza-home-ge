import type { Sheet } from "./parse";
import { isSampleIdentifier } from "./sample-row";

/**
 * Reads an APEX stock feed into the rows `apply_stock_sync` expects.
 *
 * §17 states the feed exactly: ProductCode, WarehouseCode, Quantity,
 * UpdatedAt. Until the integration service exists, the same four columns
 * arrive as a file the owner exports from APEX — which is why this parser
 * exists at all: the transport is temporary, the four columns are not.
 *
 * Two things it deliberately does not do. It does not resolve codes to
 * products or warehouses — the database does that, so a file and a future API
 * payload get identical treatment. And it never guesses a quantity: a cell
 * that is not a whole number is reported as a problem row, because a stock
 * figure read wrongly is worse than one not read at all.
 */

export type StockFeedRow = {
  rowNumber: number;
  product_code: string;
  warehouse_code: string;
  /** null when the cell could not be read as a whole number */
  quantity: number | null;
  /** §17's UpdatedAt, kept for the admin to see; the sync does not store it */
  updated_at: string | null;
};

export const FEED_FIELDS = {
  product_code: [
    "productcode", "product code", "product_code", "apex code", "apex კოდი",
    "apex product code", "apex_product_code", "პროდუქტის კოდი", "პროდუქტი",
    "item code", "stock code", "stokkod", "ürün kodu",
  ],
  warehouse_code: [
    "warehousecode", "warehouse code", "warehouse_code", "warehouse",
    "საწყობის კოდი", "საწყობი", "depo", "depo kodu", "depot",
  ],
  quantity: [
    "quantity", "qty", "stock", "რაოდენობა", "მარაგი", "ნაშთი",
    "miktar", "stok", "balance",
  ],
  updated_at: [
    "updatedat", "updated at", "updated_at", "განახლდა", "თარიღი",
    "date", "last updated", "tarih",
  ],
} as const;

export type FeedField = keyof typeof FEED_FIELDS;

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export type StockFeedParse = {
  rows: StockFeedRow[];
  mapping: Partial<Record<FeedField, string>>;
  /** no product column or no quantity column — the file is not a stock feed */
  missingRequired: boolean;
  /**
   * A single-warehouse export legitimately has no WarehouseCode column, so
   * this is reported rather than refused: the admin then says which warehouse
   * the file belongs to, and the choice is visible instead of assumed.
   */
  hasWarehouseColumn: boolean;
  headerRow: number;
  skipped: number;
};

/**
 * A quantity cell.
 *
 * `5`, `5.0` and `"5"` are five. `5.4` is not a whole number of sofas, so it
 * is refused rather than rounded — an ERP that reports fractions is reporting
 * something this model does not understand, and the admin should see that.
 * A negative figure is refused for the same reason: `apex_quantity` is a
 * physical count and the column itself forbids it.
 */
export function parseQuantity(raw: unknown): number | null {
  const text = String(raw ?? "").trim().replace(/\s| /g, "").replace(",", ".");
  if (!text || !/^-?\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > 999_999_999) return null;
  if (!Number.isInteger(value)) return null;
  return value;
}

/**
 * Finds the header row and maps the columns.
 *
 * Scans the opening rows rather than trusting the first one: every owner file
 * seen on this project so far opened with a title or a blank line.
 */
export function parseStockFeedSheet(sheet: Sheet): StockFeedParse {
  const fields = Object.entries(FEED_FIELDS) as [FeedField, readonly string[]][];

  let headerRow = -1;
  let columns: Partial<Record<FeedField, number>> = {};

  for (let i = 0; i < Math.min(sheet.length, 30); i += 1) {
    const row = sheet[i] ?? [];
    const found: Partial<Record<FeedField, number>> = {};
    for (const [field, aliases] of fields) {
      const idx = row.findIndex((cell) => aliases.includes(norm(cell) as never));
      if (idx !== -1) found[field] = idx;
    }
    // the product column alone is not a stock feed; a quantity is what makes it one
    if (found.product_code !== undefined && found.quantity !== undefined) {
      headerRow = i;
      columns = found;
      break;
    }
  }

  if (headerRow === -1) {
    return {
      rows: [], mapping: {}, missingRequired: true,
      hasWarehouseColumn: false, headerRow: -1, skipped: 0,
    };
  }

  const header = sheet[headerRow] ?? [];
  const mapping: Partial<Record<FeedField, string>> = {};
  for (const [field, idx] of Object.entries(columns) as [FeedField, number][]) {
    mapping[field] = String(header[idx] ?? `#${idx + 1}`);
  }

  const cell = (row: Sheet[number], field: FeedField): string => {
    const idx = columns[field];
    if (idx === undefined) return "";
    return String(row[idx] ?? "").trim();
  };

  const rows: StockFeedRow[] = [];
  let skipped = 0;

  for (let i = headerRow + 1; i < sheet.length; i += 1) {
    const row = sheet[i] ?? [];
    if (row.every((c) => String(c ?? "").trim() === "")) { skipped += 1; continue; }
    // the downloadable sample's own row — see `./sample-row.ts`
    if (isSampleIdentifier(cell(row, "product_code"))) { skipped += 1; continue; }

    rows.push({
      rowNumber: i + 1,
      product_code: cell(row, "product_code"),
      warehouse_code: cell(row, "warehouse_code"),
      quantity: parseQuantity(cell(row, "quantity")),
      updated_at: cell(row, "updated_at") || null,
    });
  }

  return {
    rows,
    mapping,
    missingRequired: false,
    hasWarehouseColumn: columns.warehouse_code !== undefined,
    headerRow: headerRow + 1,
    skipped,
  };
}
