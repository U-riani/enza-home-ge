/**
 * Turning what the ERP mirror holds into what the website should write (§10, §11, §17).
 *
 * Pure on purpose: this is where the decisions are, and decisions want tests.
 * The connection, the service-role writes and the cron plumbing are all
 * elsewhere.
 *
 * THE RULES, from the owner's own schema documentation:
 *   · every id is text. Nothing is cast to a number, nothing is padded and no
 *     leading zero is stripped — their `barcode` values include 27 that begin
 *     with one;
 *   · stock is keyed by `(product_id, warehouse_id)` together;
 *   · quantities stay as the strings node-postgres returns for `numeric`, so
 *     no float arithmetic happens on the way through.
 *
 * THE BRIDGE: our `products.sku` equals their `enza_products.barcode`.
 * Measured on the live data — unique on their side, 2,372 of our 4,355
 * products linked. `internal_code` was tested as a fallback and added nothing.
 */

export type ErpWarehouse = { warehouse_id: string; warehouse_name: string };
export type ErpProduct = { product_id: string; barcode: string | null };
export type ErpQuantity = { product_id: string; warehouse_id: string; live_qty: string };

/** Our side: what the catalogue already knows. */
export type OurProduct = { sku: string; apex_product_code: string | null };

/**
 * The warehouses whose stock the storefront may count as sellable.
 *
 * Agreed with the owner: the five shops and the central Lilo warehouse. The
 * four "temporary / for inventory count" warehouses and "goods in transit"
 * are still created and still receive quantities — the stock table holds the
 * truth — but `v_product_availability` leaves them out. On the live data they
 * held 1,947 units that would otherwise have been offered for sale.
 */
export const SELLABLE_WAREHOUSES = new Set([
  "1610050100", // საწყობი - Enza Home Agmashenebeli
  "1610050200", // საწყობი - Enza Home East Point
  "1610050300", // საწყობი - Enza Home City Mall
  "1610050400", // საწყობი - Enza Home Grand Mall
  "1610051100", // საწყობი - Enza Home Agmashenebeli საწყობი
  "1610888600", // საწყობი - General Lilo
]);

export type WarehousePlan = {
  apex_warehouse_code: string;
  name: string;
  is_sellable_online: boolean;
};

export function planWarehouses(rows: ErpWarehouse[]): WarehousePlan[] {
  return rows
    .filter((w) => w.warehouse_id?.trim())
    .map((w) => ({
      apex_warehouse_code: w.warehouse_id.trim(),
      name: (w.warehouse_name ?? "").trim() || w.warehouse_id.trim(),
      is_sellable_online: SELLABLE_WAREHOUSES.has(w.warehouse_id.trim()),
    }));
}

export type LinkPlan = {
  /** links to write: our SKU gets this ERP product id */
  links: { sku: string; apex_product_code: string }[];
  /** already correct, nothing to do */
  unchanged: number;
  /** our product matches an ERP product, but a DIFFERENT id is already stored */
  conflicts: { sku: string; stored: string; incoming: string }[];
  /** ERP products whose barcode appears on more than one of their rows */
  duplicateBarcodes: string[];
};

/**
 * Which `apex_product_code` values to write (§10).
 *
 * A product that already carries a different id is NOT rewritten. Re-pointing
 * a live product at another ERP record would silently move its stock, and the
 * unique index on `apex_product_code` would fail half way through a batch
 * anyway. Those come back as conflicts for a person to look at.
 */
export function planLinks(ours: OurProduct[], theirs: ErpProduct[]): LinkPlan {
  const byBarcode = new Map<string, string>();
  const duplicateBarcodes: string[] = [];
  for (const p of theirs) {
    const code = (p.barcode ?? "").trim();
    if (!code) continue;
    if (byBarcode.has(code)) duplicateBarcodes.push(code);
    else byBarcode.set(code, p.product_id);
  }

  const links: LinkPlan["links"] = [];
  const conflicts: LinkPlan["conflicts"] = [];
  let unchanged = 0;

  for (const product of ours) {
    const sku = (product.sku ?? "").trim();
    if (!sku) continue;
    const incoming = byBarcode.get(sku);
    if (!incoming) continue;
    const stored = product.apex_product_code;
    if (stored === incoming) { unchanged += 1; continue; }
    if (stored) { conflicts.push({ sku, stored, incoming }); continue; }
    links.push({ sku, apex_product_code: incoming });
  }

  return { links, unchanged, conflicts, duplicateBarcodes };
}

export type FeedRow = { product_code: string; warehouse_code: string; quantity: string };

/**
 * The stock feed, in the shape `apply_stock_sync` takes (§17).
 *
 * Only rows whose product the website can name: a feed row for an unlinked
 * product comes back as UNKNOWN_PRODUCT, and on the live data that would be
 * 2,097 rows of noise burying the problems worth reading.
 *
 * `live_qty` arrives as `numeric(18,4)` — "3.0000". The trailing zeros are
 * trimmed as TEXT. A genuinely fractional figure is passed through untouched
 * so the sync reports it as BAD_QUANTITY, rather than being rounded here
 * where nobody would see it.
 */
export function planFeed(
  quantities: ErpQuantity[],
  linkedProductIds: Set<string>,
): FeedRow[] {
  const out: FeedRow[] = [];
  for (const row of quantities) {
    const product = (row.product_id ?? "").trim();
    const warehouse = (row.warehouse_id ?? "").trim();
    if (!product || !warehouse || !linkedProductIds.has(product)) continue;
    const quantity = String(row.live_qty ?? "").trim().replace(/\.0+$/, "");
    out.push({ product_code: product, warehouse_code: warehouse, quantity });
  }
  return out;
}
