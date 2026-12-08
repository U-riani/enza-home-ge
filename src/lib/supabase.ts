import "server-only";
import { STOREFRONT_TAG } from "@/lib/cache-tags";

/**
 * Minimal server-side Supabase reader.
 *
 * Deliberately a plain `fetch` against PostgREST rather than
 * `@supabase/supabase-js`: everything this app needs is anonymous reads of
 * public catalogue data, and a 60 KB client would buy nothing. If auth,
 * realtime or storage ever arrive, swap this for the SDK — the call sites only
 * use `selectAll`.
 *
 * The anon key is safe here: it is `NEXT_PUBLIC_*` by design and every table
 * is protected by row level security, so this connection can only ever see
 * what an anonymous visitor may see — visible products, their images and
 * attributes, and the prices of the ACTIVE pricing version.
 */

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const SUPABASE_CONFIGURED = Boolean(URL_ && KEY);

/** PostgREST caps a response at 1000 rows, so paging is not optional. */
const PAGE = 1000;

/** One cached read plus two cache-busting retries. */
const ATTEMPTS = 3;

type PageResult<T> = { ok: true; rows: T[] } | { ok: false; retry: boolean };

/**
 * Fetches one page and parses it, treating a damaged body as a failure.
 *
 * A truncated response is a 200 with a body that stops mid-string, and Next
 * caches it like any other 200 — so a few seconds of upstream trouble poison
 * the data cache for the whole revalidate window and every later read throws
 * `SyntaxError: Unterminated string in JSON`. That is exactly what took the
 * first production deployment's dynamic routes down. Retries therefore carry a
 * one-off query parameter: it lands on a different cache key, so the retry is a
 * real request rather than the same bad bytes again.
 *
 * `Content-Range` is checked as well, because a body can in principle be cut at
 * a point that still parses; PostgREST reports the row span it actually sent.
 */
async function readPage<T>(
  url: string,
  revalidateSeconds: number,
  attempt: number,
): Promise<PageResult<T>> {
  const target = attempt === 0 ? url : `${url}&__retry=${Date.now()}`;

  let res: Response;
  try {
    res = await fetch(target, {
      headers: { apikey: KEY!, Authorization: `Bearer ${KEY!}` },
      /**
       * The tag is what lets the admin panel empty this cache on demand.
       * `revalidateSeconds` is the read's own timer and it is deliberately
       * long — an hour for the catalogue and the category tree — so without a
       * tag a product added, renamed or hidden in the panel could sit unseen
       * on the shop for that hour even though the page itself had
       * re-rendered. `refreshStorefront()` clears it; see lib/revalidate.ts.
       */
      next: { revalidate: revalidateSeconds, tags: [STOREFRONT_TAG] },
    });
  } catch {
    return { ok: false, retry: true };
  }
  if (!res.ok) {
    /**
     * 🔴 A 4xx HERE IS OUR OWN BUG, AND IT USED TO BE SILENT.
     *
     * 4xx is a wrong query and will not fix itself; 5xx and 429 might. Either
     * way the caller gets `null` and every surface degrades to „no products",
     * which is indistinguishable from an empty shop — and nothing was written
     * anywhere saying why.
     *
     * Found while adding the effective-category columns (0031): with the
     * migration not yet applied, PostgREST answered
     * „column products.effective_category_id does not exist" and the whole
     * catalogue rendered empty, locally, with a clean log. One line in the
     * server log turns that from a mystery into a sentence.
     *
     * Only the first attempt is reported, or a retried 5xx would log three
     * times for one failure.
     */
    if (attempt === 0) {
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      console.error(`[supabase] ${res.status} on ${url.split("?")[0]} ${detail}`);
    }
    return { ok: false, retry: res.status >= 500 || res.status === 429 };
  }

  const body = await res.text();
  let rows: T[];
  try {
    rows = JSON.parse(body) as T[];
  } catch {
    return { ok: false, retry: true };
  }
  if (!Array.isArray(rows)) return { ok: false, retry: false };

  // "Content-Range: 0-999/*" — the span the server says it sent
  const range = res.headers.get("content-range");
  const span = range?.match(/^(\d+)-(\d+)\//);
  if (span && rows.length !== Number(span[2]) - Number(span[1]) + 1) {
    return { ok: false, retry: true };
  }

  return { ok: true, rows };
}

/**
 * Reads every row of a table or view, paging until the server says there is
 * nothing left.
 *
 * Returns null — never a partial list — when storage is unconfigured or
 * unreachable. A caller that cannot tell "no prices published" from "the
 * database is down" would be free to invent a fallback, and that is exactly
 * what must not happen.
 *
 * A `path` that spans more than one page MUST carry an `order=` ending in a
 * unique column. Paging is `limit`/`offset`, and offsets into a result whose
 * sort has ties are not stable: the database may order the tied rows
 * differently for page 1 and page 2, so rows get duplicated into one page and
 * lost from the other. This is not theoretical — ordering `product_images` by
 * `sort_order` alone lost a product's images entirely and broke the build. The
 * loop below refuses to page without an order rather than returning a quietly
 * incomplete catalogue.
 */
export async function selectAll<T>(
  path: string,
  revalidateSeconds = 300,
): Promise<T[] | null> {
  if (!SUPABASE_CONFIGURED) return null;

  const ordered = /[?&]order=/.test(path);
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const sep = path.includes("?") ? "&" : "?";
    const url = `${URL_}/rest/v1/${path}${sep}limit=${PAGE}&offset=${from}`;

    let page: PageResult<T> | null = null;
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      page = await readPage<T>(url, revalidateSeconds, attempt);
      if (page.ok || !page.retry) break;
    }
    if (!page || !page.ok) return null;

    out.push(...page.rows);
    if (page.rows.length < PAGE) return out;
    if (!ordered) {
      // a developer error, not a data condition: fail loudly rather than
      // serving a catalogue with holes in it
      throw new Error(
        `selectAll("${path}"): more than one page of rows, but no \`order=\` with a ` +
          "unique tiebreaker — offset paging would drop and duplicate rows",
      );
    }
  }
}

/**
 * Reads a bounded result in one request — no paging, no `order=` requirement.
 *
 * For the narrow queries that run per request (a handful of products by slug, a
 * search, a category page). Those must never pull the whole catalogue: a
 * request-time path that reads 3,204 products makes every page render depend on
 * ~26 upstream requests, which is how one upstream wobble became a site-wide
 * outage.
 */
export async function selectSome<T>(
  path: string,
  revalidateSeconds = 300,
): Promise<T[] | null> {
  if (!SUPABASE_CONFIGURED) return null;
  const url = `${URL_}/rest/v1/${path}`;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const page = await readPage<T>(url, revalidateSeconds, attempt);
    if (page.ok) return page.rows;
    if (!page.retry) return null;
  }
  return null;
}

/** PostgREST `in.(…)` list, quoted so slugs with punctuation survive. */
export function inList(values: string[]): string {
  return `(${values.map((v) => `"${v.replace(/"/g, '\\"')}"`).join(",")})`;
}
