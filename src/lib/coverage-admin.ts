import "server-only";
import { selectAllAdmin } from "@/lib/admin-db";
import { summarise, type CoverageProduct, type CoverageSummary } from "@/lib/coverage";

/**
 * The §10 coverage screen's data.
 *
 * Reads the whole catalogue rather than a window: the question is "which
 * products can never receive stock", and an answer over the first 1,000 rows
 * would be the same silent truncation that made the first real cron sync
 * 4.6% of the stock and call it SUCCESS.
 */

export type Coverage = {
  summary: CoverageSummary;
  unlinked: CoverageProduct[];
};

export async function coverage(): Promise<Coverage> {
  const [products, priced] = await Promise.all([
    selectAllAdmin<{
      sku: string; name_ka: string; brand: string | null;
      apex_product_code: string | null; is_visible: boolean; is_active: boolean;
    }>("products?select=sku,name_ka,brand,apex_product_code,is_visible,is_active", "sku"),
    // the published price list, so "a customer can buy this today" is a fact
    // rather than an assumption
    selectAllAdmin<{ sku: string }>("v_active_prices?select=sku", "sku")
      .then((rows) => new Set(rows.map((r) => r.sku)))
      .catch(() => new Set<string>()),
  ]);

  const unlinked: CoverageProduct[] = products
    .filter((p) => !p.apex_product_code)
    .map((p) => ({
      sku: p.sku,
      name_ka: p.name_ka,
      brand: p.brand,
      is_visible: p.is_visible,
      is_active: p.is_active,
      priced: priced.has(p.sku),
    }));

  const linked = products.length - unlinked.length;
  return { summary: summarise(products.length, linked, unlinked), unlinked };
}
