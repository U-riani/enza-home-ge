import "server-only";
import type { LiveStock } from "@/lib/LiveStockProvider";
import { getCatalogue } from "@/lib/catalogue";
import { checkCartAvailability } from "@/lib/stock-check";

/**
 * Live sellable stock for a SERVER render (§12, §17).
 *
 * WHY THIS EXISTS. The product pages are prerendered, and the quantity in that
 * HTML came from the Excel snapshot baked into `src/data/inventory.ts`, dated
 * 2026-09-03. The live figure only ever arrived in the browser, so the
 * prerendered page — and the structured data a search engine reads from it —
 * quoted a seven-week-old file. Measured against the ERP mirror on 2026-10-21:
 * of the 122 products that snapshot covers, 92 agreed and **30 stated the
 * wrong quantity** (SKU 103523: page 8, ERP 2). Another 1,106 products had a
 * live figure the server never showed at all.
 *
 * It goes through `check_cart_availability` — the same SECURITY DEFINER
 * function the checkout guard and `/api/stock` use — so there is one
 * definition of "sellable" and the stock tables stay unreadable with the anon
 * key. One call answers for any number of SKUs: measured 0.68s for all 3,204,
 * 0.30s for eleven, because the cost is the round trip and not the query.
 *
 * WHAT IT WILL NOT DO. A SKU the live source has no row for is left out of the
 * answer entirely rather than reported as zero. 1,983 products are in that
 * position and they must keep the snapshot's wording; "no data" rendered as
 * "none in stock" would stop the site selling half its catalogue (§12).
 */

/** Seconds a process may answer from memory. The ERP sync runs nightly. */
const TTL = 300;

/**
 * How many narrow reads make one full read the cheaper option.
 *
 * The same reasoning as `bulk()` in `catalogue.ts`: a build renders thousands
 * of pages in one process and a request serves one page, so rather than guess
 * which we are from an environment variable, count. Past this many reads the
 * process is plainly working in bulk, so it asks once for every SKU in the
 * catalogue and answers from memory for the rest of the TTL.
 */
const BULK_AFTER = 25;

let cache = new Map<string, LiveStock>();
let loadedAt = 0;
let reads = 0;

function stale(): boolean {
  return loadedAt === 0 || Date.now() - loadedAt > TTL * 1000;
}

/**
 * Live stock for the SKUs a page is about to render.
 *
 * The result is handed to `LiveStockSeed` so the browser's first render uses
 * the very figures the server rendered — otherwise the prerendered HTML and
 * the first client render would disagree, which is a hydration error rather
 * than an update.
 */
export async function liveStockFor(skus: string[]): Promise<Record<string, LiveStock>> {
  const want = [...new Set(skus.filter(Boolean))];
  if (want.length === 0) return {};

  if (stale()) {
    cache = new Map();
    loadedAt = 0;
    reads = 0;
  }

  const missing = want.filter((sku) => !cache.has(sku));
  if (missing.length > 0) {
    reads += 1;
    await load(reads >= BULK_AFTER ? await everySku(missing) : missing);
  }

  const seed: Record<string, LiveStock> = {};
  for (const sku of want) {
    const row = cache.get(sku);
    // only a real figure is carried: an entry without data would say nothing
    // the snapshot does not already say, and the payload is sent to every
    // visitor
    if (row?.has_data) seed[sku] = row;
  }
  return seed;
}

async function load(skus: string[]): Promise<void> {
  const rows = await checkCartAvailability(skus.map((sku) => ({ sku, quantity: 1 })));
  // unreachable source: every caller keeps the snapshot's wording, which is
  // the honest answer rather than a figure invented here
  if (!rows) return;

  for (const row of rows) {
    cache.set(row.sku, { available: row.available, has_data: row.has_stock_data });
  }
  // SKUs the answer did not mention are recorded as unknown, so a second page
  // does not ask about them again inside the same TTL
  for (const sku of skus) {
    if (!cache.has(sku)) cache.set(sku, { available: null, has_data: false });
  }
  if (loadedAt === 0) loadedAt = Date.now();
}

/**
 * Every catalogue SKU, plus the ones that triggered this read.
 *
 * `getCatalogue()` is the build-time reader and is memoised per process, so in
 * the process that has already rendered BULK_AFTER pages this costs nothing.
 * If it comes back empty the read falls back to what was actually asked for.
 */
async function everySku(missing: string[]): Promise<string[]> {
  const all = (await getCatalogue()).map((p) => p.sku);
  return all.length > 0 ? [...new Set([...all, ...missing])] : missing;
}
