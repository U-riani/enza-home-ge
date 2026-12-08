import "server-only";
import { insertAdmin, rpcAdmin, selectAdmin } from "@/lib/admin-db";

/**
 * Publishing a price list — now into Supabase, where the storefront reads it.
 *
 * It used to write to Vercel Blob. That store was retired and its token is
 * gone from production, so the admin's price upload has been returning 503:
 * the only way to change a price was a script run by hand. Prices are
 * website-owned (§3.2) and APEX will never supply them, so this path had to
 * move rather than wait for the ERP integration.
 *
 * The schema (migration 0003) already models exactly this: rows land under a
 * new version, and `activate_price_version()` flips the single ACTIVE marker
 * last, inside one transaction. The storefront reads `v_active_prices`, so it
 * can never see half an import.
 */

export type PriceRecordIn = { sku: string; price: number; oldPrice?: number | null };

export type PublishResult = {
  versionId: string;
  rowsInFile: number;
  rowsPublished: number;
  rowsSkipped: number;
};

export type PriceVersionMeta = {
  id: string;
  file_name: string;
  mode: string;
  status: string;
  published_by: string;
  published_at: string;
  rows_in_file: number;
  rows_published: number;
  rows_skipped: number;
  rows_blocked: number;
  note: string | null;
};

const CHUNK = 500;

/** Every SKU the catalogue knows, so a price cannot be filed against nothing. */
export async function catalogueSkus(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (let from = 0; ; from += 1000) {
    const rows = await selectAdmin<{ id: string; sku: string }[]>(
      `products?select=id,sku&order=sku,id&limit=1000&offset=${from}`,
    );
    for (const r of rows) map.set(r.sku, r.id);
    if (rows.length < 1000) return map;
  }
}

export async function publishPriceVersion(
  fileName: string,
  mode: "full" | "partial",
  records: PriceRecordIn[],
  by: string,
): Promise<PublishResult> {
  const skuToId = await catalogueSkus();

  const rows: {
    sku: string; product_id: string; price: number; old_price: number | null; source_row: number;
  }[] = [];
  let skipped = 0;

  records.forEach((r, i) => {
    const id = skuToId.get(r.sku);
    // a price for a SKU the catalogue does not have is dropped, not guessed at
    if (!id) { skipped += 1; return; }
    const price = Number(r.price);
    if (!Number.isFinite(price) || price <= 0) { skipped += 1; return; }
    const old = r.oldPrice === null || r.oldPrice === undefined ? null : Number(r.oldPrice);
    rows.push({
      sku: r.sku,
      product_id: id,
      price,
      // an "old price" at or below the new one is not a discount; stored as
      // absent so no 0% badge can appear
      old_price: old !== null && Number.isFinite(old) && old > price ? old : null,
      source_row: i + 1,
    });
  });

  const version = await insertAdmin<{ id: string }[]>(
    "price_versions",
    {
      file_name: fileName.slice(0, 200),
      mode,
      status: "SUPERSEDED",
      published_by: by.slice(0, 80),
      rows_in_file: records.length,
      rows_published: rows.length,
      rows_skipped: skipped,
      rows_blocked: 0,
      note: "admin upload",
    },
    true,
  );
  const versionId = version[0].id;

  for (let i = 0; i < rows.length; i += CHUNK) {
    await insertAdmin(
      "product_prices",
      rows.slice(i, i + CHUNK).map((r) => ({ ...r, version_id: versionId })),
    );
  }

  // the switch flips last; until this returns, the storefront still serves the
  // previous version in full
  await rpcAdmin("activate_price_version", { p_version: versionId, p_by: by });

  return {
    versionId,
    rowsInFile: records.length,
    rowsPublished: rows.length,
    rowsSkipped: skipped,
  };
}

export async function activeVersion(): Promise<PriceVersionMeta | null> {
  const rows = await selectAdmin<PriceVersionMeta[]>(
    "price_versions?status=eq.ACTIVE&select=*&limit=1",
  );
  return rows[0] ?? null;
}

export function priceHistory(limit = 20) {
  return selectAdmin<PriceVersionMeta[]>(
    `price_versions?select=*&order=published_at.desc&limit=${limit}`,
  );
}

/** The rows of the live version, so a preview can show the real old price. */
export async function activePriceRecords(): Promise<PriceRecordIn[]> {
  const out: PriceRecordIn[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = await selectAdmin<{ sku: string; price: string; old_price: string | null }[]>(
      `v_active_prices?select=sku,price,old_price&order=sku&limit=1000&offset=${from}`,
    );
    for (const r of rows) {
      out.push({
        sku: r.sku,
        price: Number(r.price),
        oldPrice: r.old_price === null ? null : Number(r.old_price),
      });
    }
    if (rows.length < 1000) return out;
  }
}

export function rollbackTo(versionId: string, by: string) {
  return rpcAdmin<string>("rollback_price_version", { p_target: versionId, p_by: by });
}

/**
 * Translates a Supabase pricing version into the shape the admin screen has
 * always spoken, so moving the storage did not require rewriting the UI.
 */
export function toVersionMeta(v: PriceVersionMeta) {
  return {
    id: v.id,
    dataset: "pricing" as const,
    fileName: v.file_name,
    publishedAt: v.published_at,
    publishedBy: v.published_by,
    mode: (v.mode === "full" ? "full" : "partial") as "full" | "partial",
    recordCount: v.rows_published,
    counts: {
      rows: v.rows_in_file,
      matched: v.rows_published,
      unmatched: v.rows_skipped,
      invalid: 0,
      duplicate: 0,
      changed: 0,
      discountChanged: 0,
      unchanged: 0,
      missing: 0,
    },
  };
}
