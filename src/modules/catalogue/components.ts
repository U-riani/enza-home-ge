/** Draft BOM domain. Identifiers are text and never coerced to numbers. */
export type Component = { erp_id: string; required_quantity: number };
export type ErpItem = { erp_id: string; barcode: string | null; internal_code: string | null; secondary_barcode: string | null; master_product_id: string | null; source_present: boolean | null; name: string };
export type DraftComponent = Component & ErpItem;
export type ComponentDraft = { revision: number; components: DraftComponent[] };
export function validateComponents(value: unknown): Component[] {
  if (!Array.isArray(value) || value.length > 100) throw new Error("INVALID_MAPPING");
  const seen = new Set<string>();
  return value.map((raw: unknown) => {
    if (!raw || typeof raw !== "object") throw new Error("INVALID_MAPPING");
    const { erp_id, required_quantity } = raw as Partial<Component>;
    if (typeof erp_id !== "string" || !erp_id.trim() || erp_id.length > 200 ||
        typeof required_quantity !== "number" || !Number.isInteger(required_quantity) ||
        required_quantity < 1 || required_quantity > 10000 || seen.has(erp_id)) {
      throw new Error("INVALID_MAPPING");
    }
    seen.add(erp_id);
    return { erp_id, required_quantity };
  });
}
export type StockRow = { erp_id: string; warehouse_id: string; on_hand: number; reserved: number };
/** Complete units per eligible warehouse; no cross-warehouse assembly.
 * Missing stock is unavailable. Rows must be unique by ERP ID + warehouse.
 * This is a planning calculation, NOT the transactional checkout engine.
 */
export function availableCompleteUnits(components: Component[], stock: StockRow[], eligible: ReadonlySet<string>): number {
  const bom = validateComponents(components);
  if (!bom.length) return 0;
  const byWarehouse = new Map<string, Map<string, number>>();
  for (const row of stock) {
    if (!eligible.has(row.warehouse_id)) continue;
    if (!Number.isSafeInteger(row.on_hand) || !Number.isSafeInteger(row.reserved) || row.reserved < 0) throw new Error("INVALID_STOCK");
    const quantities = byWarehouse.get(row.warehouse_id) ?? new Map<string, number>();
    if (quantities.has(row.erp_id)) throw new Error("DUPLICATE_STOCK");
    quantities.set(row.erp_id, Math.max(0, row.on_hand - row.reserved));
    byWarehouse.set(row.warehouse_id, quantities);
  }
  let total = 0;
  for (const quantities of byWarehouse.values()) {
    total += Math.min(...bom.map(c => Math.floor((quantities.get(c.erp_id) ?? 0) / c.required_quantity)));
  }
  return total;
}
/** Aggregate shared ERP demand across the basket before reservation. */
export function componentDemand(lines: {quantity: number; components: Component[]}[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const line of lines) {
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 99) throw new Error("INVALID_QUANTITY");
    const bom = validateComponents(line.components);
    if (!bom.length) throw new Error("UNMAPPED_PRODUCT");
    for (const c of bom) {
      const total = (result.get(c.erp_id) ?? 0) + c.required_quantity * line.quantity;
      if (!Number.isSafeInteger(total)) throw new Error("INVALID_QUANTITY");
      result.set(c.erp_id, total);
    }
  }
  return result;
}
