import type { InventoryRecord, InventorySnapshot } from "@/data/inventory";
import type { MasterRecord, MasterSnapshot } from "@/data/master";
import type { ImportReport } from "./types";

/**
 * Applying an import.
 *
 * These are pure functions on purpose: today the admin screen holds the result
 * in memory, tomorrow the same functions run against the database. The rule
 * they encode is the one the client insisted on — an inventory file only ever
 * writes quantities, a master file only ever writes orderability.
 */

export function applyInventoryImport(
  current: InventorySnapshot,
  records: InventoryRecord[],
  report: ImportReport,
): InventorySnapshot {
  if (report.rejected) return current;
  const next = new Map(current.records.map((r) => [r.sku, { ...r }]));
  for (const rec of records) {
    const existing = next.get(rec.sku);
    // stock figures are the only fields an inventory file owns: never MTS/MTO,
    // never orderability, never catalogue data, never price
    if (existing) {
      existing.quantity = rec.quantity;
      existing.onHand = rec.onHand;
      existing.reserved = rec.reserved;
      existing.warehouses = rec.warehouses;
    } else {
      next.set(rec.sku, rec);
    }
  }
  return {
    lastUpdated: report.parsedAt,
    isDemo: false,
    sourceFile: report.fileName,
    records: [...next.values()],
  };
}

export function applyMasterImport(
  current: MasterSnapshot,
  records: MasterRecord[],
  report: ImportReport,
): MasterSnapshot {
  if (report.rejected) return current;
  const next = new Map(current.records.map((r) => [r.sku, { ...r }]));
  for (const rec of records) {
    const existing = next.get(rec.sku);
    if (existing) {
      existing.orderable = rec.orderable;
      existing.productionType = rec.productionType;
      existing.productCode = rec.productCode || existing.productCode;
    } else {
      next.set(rec.sku, rec);
    }
  }
  return {
    lastUpdated: report.parsedAt,
    isDemo: false,
    sourceFile: report.fileName,
    records: [...next.values()],
  };
}
