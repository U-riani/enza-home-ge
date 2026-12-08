/**
 * Excel import contracts.
 *
 * Two different files, two different meanings — kept apart on purpose:
 *
 *   Inventory (weekly)  → how many units are physically in stock right now.
 *   Master   (monthly)  → which SKUs may be ordered at all, and MTS vs MTO.
 *
 * A Master import must never touch quantities, and an Inventory import must
 * never change orderability. `applyInventoryImport` / `applyMasterImport`
 * enforce that separation.
 */

export type ImportKind = "inventory" | "master";

export type RowStatus = "updated" | "created" | "unmatched" | "duplicate" | "invalid";

export type RowResult = {
  row: number;
  sku: string | null;
  status: RowStatus;
  message?: string;
};

export type ImportReport = {
  kind: ImportKind;
  fileName: string;
  /** ISO timestamp of the parse, not of the upload */
  parsedAt: string;
  totalRows: number;
  counts: Record<RowStatus, number>;
  rows: RowResult[];
  /** true when nothing was applied because the file failed validation */
  rejected: boolean;
  errors: string[];
};

/** Column aliases accepted for each field, matched case/space-insensitively. */
/**
 * Inventory column aliases.
 *
 * The owner's live stock export ("Enza Home live stock 03.09.xlsx") is Georgian
 * headed: `შტრიხკოდი` is the barcode that joins to our `sku`, `live ნაშთი` is
 * the physical balance and `რეზერვი` the units already committed. Its
 * `შიდა კოდი` is an ERP code that does not join to the catalogue, so it is not
 * accepted as an identifier.
 */
export const INVENTORY_COLUMNS = {
  sku: ["შტრიხკოდი", "barcode", "sku", "კოდი", "პროდუქტის კოდი", "product code", "productcode", "stok kodu"],
  quantity: ["live ნაშთი", "ნაშთი", "quantity", "qty", "რაოდენობა", "stock", "miktar", "adet"],
  reserved: ["რეზერვი", "reserved", "reserve", "rezerv"],
  warehouse: ["საწყობი", "warehouse", "depo", "location"],
} as const;

/**
 * Master column aliases.
 *
 * The owner's real file ("YB&EH updated price list aug.xlsx") uses `Item ID`
 * for the identifier that joins to our catalogue and `MTO/MTS` for the
 * production type, with a Turkish header row above the English one. Its
 * `Malzeme Kodu` / `Material Code` is a separate Yataş ERP code that does not
 * join to the catalogue, so it is read as `productCode` only, never as the key.
 */
export const MASTER_COLUMNS = {
  sku: ["item id", "itemid", "sku", "კოდი", "პროდუქტის კოდი", "stok kodu"],
  productCode: ["malzeme kodu", "material code", "product code", "productcode", "პროდუქტის კოდი", "model", "model code"],
  orderable: ["orderable", "შეკვეთადი", "available to order", "siparis"],
  productionType: ["mto/mts", "mts/mto", "production type", "productiontype", "წარმოების ტიპი", "tip"],
  /** `KK` on this column marks a discontinued line */
  status: ["ürün durumu", "urun durumu", "product status", "სტატუსი", "status"],
} as const;

/** Status values that mean the line is discontinued and must not be orderable. */
export const DISCONTINUED_STATUSES = new Set(["kk"]);

export const EMPTY_COUNTS: Record<RowStatus, number> = {
  updated: 0, created: 0, unmatched: 0, duplicate: 0, invalid: 0,
};
