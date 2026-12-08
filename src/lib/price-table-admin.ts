import "server-only";
import { ADMIN_CATALOGUE_TAG, selectAllAdmin, selectAllAdminCached } from "@/lib/admin-db";
import { recordAdminAction } from "@/lib/admin-audit";
import { mergePrices } from "@/lib/bulk-import";
import { activePriceRecords, catalogueSkus, publishPriceVersion } from "@/lib/pricing-publish";
import { discountPercent, type PriceEdit, type PriceRow } from "@/lib/price-table";

/**
 * Reading the price list for the panel, and correcting one row of it.
 *
 * The read is the whole catalogue joined to the active price version in
 * memory, which is how `coverage-admin.ts` and the product finder already do
 * it: two paged reads of a few columns each, rather than a join PostgREST
 * cannot express between a table and a view. The catalogue half is cached
 * under the same tag the price routes already invalidate, so a published
 * correction shows immediately.
 */

const CATALOGUE_TTL = 120;

type ProductRow = {
  sku: string;
  name_ka: string;
  barcode: string | null;
  is_visible: boolean;
  is_active: boolean;
};

export type PriceTableData = {
  rows: PriceRow[];
  /** set when the prices could not be read — the table then says so */
  priceError: string | null;
};

export async function priceTable(): Promise<PriceTableData> {
  const products = await selectAllAdminCached<ProductRow>(
    "products?select=sku,name_ka,barcode,is_visible,is_active",
    "sku", CATALOGUE_TTL, ADMIN_CATALOGUE_TAG,
  );

  /**
   * 🔴 A FAILED PRICE READ IS REPORTED, NOT SHOWN AS „no price".
   *
   * Every product in this table would otherwise read „ფასის გარეშე", and the
   * owner's reasonable response to a catalogue that has apparently lost its
   * prices is to start typing them in again. The same rule as
   * `honest-reads.sh` elsewhere in the panel.
   */
  let prices: { sku: string; price: string; old_price: string | null }[] = [];
  let priceError: string | null = null;
  try {
    prices = await selectAllAdmin<{ sku: string; price: string; old_price: string | null }>(
      "v_active_prices?select=sku,price,old_price", "sku",
    );
  } catch (err) {
    priceError = err instanceof Error ? err.message : "ფასები ვერ წაიკითხა.";
  }

  const priceOf = new Map(prices.map((p) => [p.sku, p]));
  const rows: PriceRow[] = products.map((p) => {
    const found = priceOf.get(p.sku);
    return {
      sku: p.sku,
      name: p.name_ka,
      barcode: p.barcode,
      isVisible: p.is_visible,
      isActive: p.is_active,
      price: found ? Number(found.price) : null,
      oldPrice: found?.old_price ? Number(found.old_price) : null,
    };
  });

  return { rows, priceError };
}

/** A SKU the catalogue does not have: the caller's mistake, not a failure. */
export class UnknownSkuError extends Error {}

export type ManualPriceResult = {
  sku: string;
  before: { price: number | null; oldPrice: number | null };
  after: PriceEdit;
  versionId: string;
  /** how many products kept the price they already had */
  kept: number;
};

/**
 * One corrected row, published as a version.
 *
 * 🔴 THE ACTIVE LIST IS READ AND RE-PUBLISHED WITH THIS ROW LAID OVER IT. The
 * storefront reads one ACTIVE version and nothing else, and
 * `activate_price_version` flips the whole list — so publishing the single
 * corrected row would leave every other priced product with no price at all.
 * The bulk import solved this already; this is the same `mergePrices` call
 * with one row instead of fifty.
 *
 * The caller refreshes the storefront. It is not done here because the route
 * is the thing `tests/storefront-refresh.sh` can see, and a revalidation
 * buried in a library is one the guard cannot check.
 */
export async function setManualPrice(
  sku: string, edit: PriceEdit, by: string, reason: string,
): Promise<ManualPriceResult> {
  /**
   * 🔴 AN UNKNOWN SKU IS REFUSED HERE, not dropped later.
   *
   * `publishPriceVersion` skips a price filed against a product the catalogue
   * does not have — right for a file of a thousand rows, wrong for one row
   * somebody typed: the version would publish successfully, without the row,
   * and the screen would say „saved" over a price that does not exist.
   */
  const known = await catalogueSkus();
  if (!known.has(sku)) {
    throw new UnknownSkuError(`ასეთი SKU კატალოგში არ არის: ${sku}`);
  }

  const active = await activePriceRecords();
  const before = active.find((r) => r.sku === sku) ?? null;

  const merged = mergePrices(active, [{
    sku,
    price: edit.price,
    // `mergePrices` keeps the previous „was" figure when a row does not
    // mention one — which is right for a file and wrong here: clearing the old
    // price is something the owner does on purpose, so it is sent explicitly
    oldPrice: edit.oldPrice,
  }]);

  /**
   * 🔴 AND THE CLEARED „WAS" FIGURE IS APPLIED AFTERWARDS. `mergePrices` falls
   * back to the stored old price when it is given null, so a correction that
   * REMOVES a promotion would have kept the struck-through figure and the
   * product would still have shown a discount badge. One line, and it is the
   * difference between „the promotion is over" and „the promotion is still on
   * the card".
   */
  const row = merged.find((r) => r.sku === sku);
  if (row) row.oldPrice = edit.oldPrice;

  const result = await publishPriceVersion(
    `ხელით — ${sku}`, "partial", merged, by,
  );

  await recordAdminAction({
    entityType: "price",
    entityId: sku,
    action: "MANUAL_PRICE",
    by,
    field: "price",
    from: before ? formatPair(Number(before.price), before.oldPrice === null ? null : Number(before.oldPrice)) : null,
    to: formatPair(edit.price, edit.oldPrice),
    reason,
  });

  return {
    sku,
    before: {
      price: before ? Number(before.price) : null,
      oldPrice: before?.oldPrice === null || before?.oldPrice === undefined
        ? null
        : Number(before.oldPrice),
    },
    after: edit,
    versionId: result.versionId,
    kept: Math.max(0, result.rowsPublished - 1),
  };
}

/** „80 (იყო 100, -20%)" — one readable cell in the history. */
function formatPair(price: number, oldPrice: number | null): string {
  const pct = discountPercent(price, oldPrice);
  if (oldPrice === null || pct === null) return `${price}`;
  return `${price} (იყო ${oldPrice}, -${pct}%)`;
}
