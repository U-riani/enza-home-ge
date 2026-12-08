/**
 * LIVE STOCK — real data.
 *
 * Source: "Enza Home live stock 03.09.xlsx", single sheet, 2,988 rows.
 * Joined to the catalogue on `შტრიხკოდი` (barcode) against our `sku`. The
 * file's `შიდა კოდი` does not join to `sku` at all; it matches the Master
 * file's Malzeme Kodu instead, and both routes were checked against each other
 * and agreed on every product and every quantity.
 *
 * A product occupies one row per warehouse across six locations, so `onHand`
 * is the sum of `live ნაშთი` and `reserved` the sum of `რეზერვი`. `quantity`
 * is what the site may actually sell: on hand minus reserved, floored at zero.
 *
 * The export carries no zero-quantity rows at all, so it lists only what is
 * currently in stock rather than being a full snapshot. A catalogue product
 * absent from this table therefore has no stock on hand and falls through to
 * the Master file's MTS/MTO lead times — it is never reported as a hard zero
 * on this file's authority alone.
 *
 * This file owns quantities only. It must never write MTS/MTO, orderability,
 * catalogue fields or prices — the `საბითუმო ფასი` column is a wholesale
 * figure and is deliberately not imported.
 */

/** One location's share of a product's stock. Admin and debugging only. */
export type WarehouseStock = {
  name: string;
  onHand: number;
  reserved: number;
};

export type InventoryRecord = {
  sku: string;
  /**
   * Sellable stock, and the only figure a customer ever sees.
   * `onHand − reserved`, computed once per product after every warehouse row
   * has been aggregated — never per row and never from a single location.
   */
  quantity: number;
  /** SUM(live ნაშთი) across every warehouse holding this product */
  onHand: number;
  /** SUM(რეზერვი) across every warehouse: units already sold to someone else */
  reserved: number;
  /** per-location breakdown, kept for admin and debugging, never shown on the site */
  warehouses: WarehouseStock[];
  warehouseStatus: "ok" | "reserved" | "damaged";
};

export type InventorySnapshot = {
  /** null until a real file has been imported */
  lastUpdated: string | null;
  isDemo: boolean;
  sourceFile: string | null;
  records: InventoryRecord[];
};

export const INVENTORY: InventorySnapshot = {
  lastUpdated: "2026-09-03",
  isDemo: false,
  sourceFile: "Enza Home live stock 03.09.xlsx",
  records: [
  { sku: "103523", quantity: 8, onHand: 8, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 6, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "734347", quantity: 4, onHand: 4, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "734349", quantity: 0, onHand: 1, reserved: 1, warehouses: [{ name: "General Lilo", onHand: 1, reserved: 1 }], warehouseStatus: "ok" },
  { sku: "734350", quantity: 0, onHand: 1, reserved: 1, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 1 }], warehouseStatus: "ok" },
  { sku: "734351", quantity: 2, onHand: 6, reserved: 4, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 2, reserved: 2 }, { name: "General Lilo", onHand: 2, reserved: 2 }], warehouseStatus: "ok" },
  { sku: "734353", quantity: 0, onHand: 1, reserved: 1, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 1 }], warehouseStatus: "ok" },
  { sku: "734356", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "903877", quantity: 16, onHand: 16, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 12, reserved: 0 }, { name: "Enza Home East Point", onHand: 2, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "975730", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "979894", quantity: 9, onHand: 9, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 3, reserved: 0 }, { name: "Enza Home East Point", onHand: 3, reserved: 0 }, { name: "General Lilo", onHand: 3, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1145460", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1216543", quantity: 19, onHand: 19, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli საწყობი", onHand: 11, reserved: 0 }, { name: "Enza Home East Point", onHand: 4, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1226385", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1236209", quantity: 26, onHand: 26, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 21, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 3, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1237438", quantity: 25, onHand: 25, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 3, reserved: 0 }, { name: "Enza Home East Point", onHand: 8, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 8, reserved: 0 }, { name: "General Lilo", onHand: 6, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1237439", quantity: 14, onHand: 14, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 8, reserved: 0 }, { name: "General Lilo", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1237440", quantity: 25, onHand: 25, reserved: 0, warehouses: [{ name: "Enza Home City Mall", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 4, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 6, reserved: 0 }, { name: "General Lilo", onHand: 14, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1237441", quantity: 24, onHand: 24, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 6, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 10, reserved: 0 }, { name: "General Lilo", onHand: 6, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1237442", quantity: 21, onHand: 21, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 20, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1286165", quantity: 6, onHand: 6, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 1, reserved: 0 }, { name: "Enza Home City Mall", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1311910", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1311911", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1311912", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1311913", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1323321", quantity: 13, onHand: 13, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 12, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1335201", quantity: 4, onHand: 4, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1354647", quantity: 1, onHand: 3, reserved: 2, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 1 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 1 }], warehouseStatus: "ok" },
  { sku: "1402061", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1402063", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1402065", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1425427", quantity: 5, onHand: 5, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 3, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1425429", quantity: 9, onHand: 9, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 2, reserved: 0 }, { name: "General Lilo", onHand: 7, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1425432", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1425433", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1425446", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1425448", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1425453", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1425456", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli საწყობი", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1432992", quantity: 0, onHand: 1, reserved: 1, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 1 }], warehouseStatus: "ok" },
  { sku: "1468747", quantity: 8, onHand: 8, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "General Lilo", onHand: 6, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1468748", quantity: 7, onHand: 7, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1468755", quantity: 0, onHand: 2, reserved: 2, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 1 }, { name: "General Lilo", onHand: 1, reserved: 1 }], warehouseStatus: "ok" },
  { sku: "1468756", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1468766", quantity: 7, onHand: 7, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1468768", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1468791", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1468796", quantity: 2, onHand: 3, reserved: 1, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 1 }], warehouseStatus: "ok" },
  { sku: "1468798", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1470708", quantity: 17, onHand: 17, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 5, reserved: 0 }, { name: "Enza Home East Point", onHand: 6, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 5, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1476182", quantity: 5, onHand: 5, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1477396", quantity: 5, onHand: 5, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 4, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1492526", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1492527", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1504022", quantity: 6, onHand: 6, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 2, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1504026", quantity: 4, onHand: 4, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1504028", quantity: 8, onHand: 9, reserved: 1, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 6, reserved: 1 }], warehouseStatus: "ok" },
  { sku: "1504031", quantity: 7, onHand: 7, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 2, reserved: 0 }, { name: "General Lilo", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1504032", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1530587", quantity: 3, onHand: 4, reserved: 1, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 3, reserved: 1 }], warehouseStatus: "ok" },
  { sku: "1530589", quantity: 7, onHand: 7, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 5, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1530599", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1530603", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1537068", quantity: 8, onHand: 8, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 5, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1543621", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1543627", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1543646", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1556414", quantity: 19, onHand: 19, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli საწყობი", onHand: 15, reserved: 0 }, { name: "Enza Home City Mall", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1556417", quantity: 5, onHand: 5, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli საწყობი", onHand: 4, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1566935", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1579954", quantity: 6, onHand: 6, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1580825", quantity: 0, onHand: 2, reserved: 2, warehouses: [{ name: "General Lilo", onHand: 2, reserved: 2 }], warehouseStatus: "ok" },
  { sku: "1590902", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1594812", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1597952", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1597962", quantity: 6, onHand: 6, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1597963", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1597964", quantity: 11, onHand: 11, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 3, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 7, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1600881", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "General Lilo", onHand: 3, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1601656", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1657606", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "1657612", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11619045", quantity: 27, onHand: 27, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli საწყობი", onHand: 23, reserved: 0 }, { name: "Enza Home East Point", onHand: 3, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11695091", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 3, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11700049", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11700050", quantity: 6, onHand: 6, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 3, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11700052", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11700053", quantity: 5, onHand: 5, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 3, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11700054", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11700055", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11700062", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "11894275", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "12263208", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "12264126", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "12264135", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "12264136", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "12264137", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "12494363", quantity: 8, onHand: 12, reserved: 4, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 4, reserved: 0 }, { name: "Enza Home East Point", onHand: 6, reserved: 2 }, { name: "General Lilo", onHand: 2, reserved: 2 }], warehouseStatus: "ok" },
  { sku: "12510205", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "12510206", quantity: 6, onHand: 6, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "12547112", quantity: 10, onHand: 10, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 5, reserved: 0 }, { name: "Enza Home East Point", onHand: 2, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "12968122", quantity: 32, onHand: 32, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 2, reserved: 0 }, { name: "Enza Home East Point", onHand: 6, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 11, reserved: 0 }, { name: "General Lilo", onHand: 12, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13013661", quantity: 4, onHand: 4, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 3, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13013677", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13099098", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13108236", quantity: 1, onHand: 1, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13129643", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13150275", quantity: 11, onHand: 11, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 5, reserved: 0 }, { name: "Enza Home East Point", onHand: 4, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13209865", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home Agmashenebeli საწყობი", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13235641", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13235646", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13283847", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13283848", quantity: 4, onHand: 4, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13283860", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13501848", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13564932", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13651905", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 2, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13678550", quantity: 10, onHand: 10, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 4, reserved: 0 }, { name: "Enza Home East Point", onHand: 2, reserved: 0 }, { name: "General Lilo", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13877328", quantity: 2, onHand: 2, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13898258", quantity: 8, onHand: 8, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 4, reserved: 0 }, { name: "Enza Home Grand Mall", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "13910421", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 3, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "14329956", quantity: 3, onHand: 3, reserved: 0, warehouses: [{ name: "Enza Home Agmashenebeli", onHand: 1, reserved: 0 }, { name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 1, reserved: 0 }], warehouseStatus: "ok" },
  { sku: "14399940", quantity: 5, onHand: 5, reserved: 0, warehouses: [{ name: "Enza Home East Point", onHand: 1, reserved: 0 }, { name: "General Lilo", onHand: 4, reserved: 0 }], warehouseStatus: "ok" },
  ],
};

export const INVENTORY_BY_SKU = new Map(INVENTORY.records.map((r) => [r.sku, r]));
