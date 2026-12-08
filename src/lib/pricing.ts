import { PRODUCTS } from "@/data/products";
import {
  CURRENCY,
  type PriceRecord,
  type ResolvedPrice,
} from "@/lib/pricing-types";


/**
 * The single source of truth for every customer-facing price.
 *
 * Nothing in the UI reads `product.price`. It reads `priceFor(sku)`, which
 * returns a figure ONLY when the owner has published an official Georgian
 * pricing version containing that SKU.
 *
 * There is no catalogue fallback. The figures in `src/data/products.ts` were
 * converted from the Turkish site at an indicative rate and were never
 * confirmed as Georgian retail prices. They remain in the file because the
 * migration still references them, but they are legacy data: exposing one to a
 * customer — on a card, in search, in the basket, in structured data — would
 * be presenting an invented number as a real price. Until a pricing version is
 * published a product is simply unpriced, and the storefront says so.
 *
 * The published version now lives in Supabase: `public.v_active_prices` shows
 * only the rows of the one ACTIVE `price_versions` row, so activation and
 * rollback are a status flip in the database rather than anything this module
 * has to reason about. If the database is unreachable the map comes back
 * EMPTY, which renders every product unpriced — the safe direction. It must
 * never fall back to a figure from anywhere else.
 */

export type { ResolvedPrice } from "@/lib/pricing-types";
export { hasPrice, PRICE_UNKNOWN_LABEL, CTA_ORDER, CTA_ENQUIRY } from "@/lib/pricing-types";

/**
 * 🔴 THERE IS DELIBERATELY NO IN-PROCESS CACHE HERE (removed 2026-11-19).
 *
 * This module used to memoise the price map in a module-level variable for 30
 * seconds. Nothing could clear it: `revalidatePath` and `revalidateTag` empty
 * Next's caches, not a variable living in a warm serverless instance, and the
 * `clearPricingCache()` written for the job was never called from anywhere.
 * So a freshly published price list could re-render the whole shop and still
 * be quoted the old figures for another half minute — on the one surface
 * where being out of date costs money.
 *
 * The read below is already cached where it can be invalidated: `selectAll`
 * keeps it in Next's data cache for five minutes under `STOREFRONT_TAG`, and
 * publishing a version clears exactly that. Losing the variable costs a cache
 * lookup per render and buys an invalidation that works.
 */

/** One row of `public.v_active_prices`. */
type ActivePriceRow = {
  sku: string;
  price: number | string;
  old_price: number | string | null;
  currency: string;
};

/**
 * Loads the active pricing version from Supabase.
 *
 * Safe to call when the database is unset or down: the result is an empty map,
 * which makes every product unpriced rather than wrongly priced.
 */
export async function loadActivePricing(): Promise<Map<string, PriceRecord>> {
  // imported here rather than at module scope: `@/lib/supabase` is marked
  // `server-only`, and this module is also exercised by the test runner and by
  // client components that only ever call `priceFor`.
  const { selectAll, SUPABASE_CONFIGURED } = await import("@/lib/supabase");
  if (!SUPABASE_CONFIGURED) return new Map();

  const rows = await selectAll<ActivePriceRow>(
    "v_active_prices?select=sku,price,old_price,currency&order=sku",
  );
  const map = new Map<string, PriceRecord>();

  // numeric(12,2) arrives as a string over PostgREST; a NaN must drop the row
  // rather than become 0, which would render as a real price of nothing.
  for (const r of rows ?? []) {
    const price = Number(r.price);
    if (!Number.isFinite(price) || price <= 0) continue;
    const old = r.old_price === null ? null : Number(r.old_price);
    map.set(r.sku, {
      sku: r.sku,
      price,
      oldPrice: old !== null && Number.isFinite(old) && old > price ? old : null,
      currency: CURRENCY,
    });
  }

  return map;
}

/** Every SKU the catalogue knows about, used only to tell apart the two
 *  unpriced states. It carries no figure. */
const KNOWN_SKUS = new Set(PRODUCTS.map((p) => p.sku));

/**
 * INTERNAL ONLY — the unconfirmed catalogue figure.
 *
 * For migration reports, admin diffing and debugging. It must never be
 * rendered, summed, submitted or emitted as structured data. Nothing under
 * `src/components` or `src/app` may call this.
 */
export function legacyCataloguePrice(
  sku: string,
): { price: number; oldPrice: number | null } | null {
  const p = PRODUCTS.find((x) => x.sku === sku);
  return p ? { price: p.price, oldPrice: p.oldPrice } : null;
}

let active: Map<string, PriceRecord> = new Map();

/**
 * Synchronous resolver used by rendering code.
 *
 * `primePricing()` is awaited once per request in a server component or route;
 * after that every component can resolve a price without threading promises
 * through the tree.
 */
export async function primePricing(): Promise<void> {
  active = await loadActivePricing();
}

/**
 * Installs a pricing version directly.
 *
 * Mirrors `setActiveBusinessData` in the availability engine: it lets tests and
 * the rollback path swap the active version without going through storage.
 */
export function setActivePricing(records: PriceRecord[] | null): void {
  active = new Map((records ?? []).map((r) => [r.sku, r]));
}

export function priceFor(sku: string): ResolvedPrice {
  const pub = active.get(sku);
  if (pub) {
    return {
      price: pub.price,
      oldPrice: pub.oldPrice,
      currency: pub.currency,
      published: true,
      status: "PUBLISHED_PRICE",
    };
  }
  return {
    price: null,
    oldPrice: null,
    currency: CURRENCY,
    published: false,
    status: KNOWN_SKUS.has(sku) ? "UNPUBLISHED_PRICE" : "MISSING_PRICE",
  };
}

/** True once the owner has published a pricing version. */
export function pricingIsPublished(): boolean {
  return active.size > 0;
}

export function pricingCoverage(): { published: number; catalogue: number } {
  return { published: active.size, catalogue: PRODUCTS.length };
}
