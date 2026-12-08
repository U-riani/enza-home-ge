import "server-only";

/**
 * Checking that an address really serves a photograph.
 *
 * Shared by the photo import and the unified import (owner's requests,
 * 2026-11-14 and 2026-11-15) — one implementation, because two would drift
 * and the one that drifted would be the one that let a broken image through.
 */
const URL_TIMEOUT = 8000;
export const PARALLEL = 6;

/**
 * 🔴 WHAT THE ADDRESS ACTUALLY SERVES, not what it looks like.
 *
 * A Google Drive share link is a perfectly well-formed https URL that returns
 * an HTML page. Written into the catalogue it gives every product a broken
 * image, and nothing anywhere says so until a customer sees it. So each
 * address is fetched and the content type is read.
 *
 * HEAD first because it costs nothing; a CDN that refuses HEAD (several do)
 * is retried with a one-byte ranged GET rather than being failed, and a host
 * that refuses both is reported as unreachable instead of being written.
 */
export async function servesAnImage(url: string): Promise<string | null> {
  const look = async (method: "HEAD" | "GET") => {
    const stop = AbortSignal.timeout(URL_TIMEOUT);
    return fetch(url, {
      method,
      redirect: "follow",
      cache: "no-store",
      signal: stop,
      headers: method === "GET" ? { Range: "bytes=0-0" } : undefined,
    });
  };

  let res: Response;
  try {
    res = await look("HEAD");
    if (!res.ok || !res.headers.get("content-type")) res = await look("GET");
  } catch {
    try {
      res = await look("GET");
    } catch {
      return "მისამართი არ პასუხობს.";
    }
  }
  if (!res.ok) return `მისამართმა დააბრუნა ${res.status}.`;
  const type = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!type) return "მისამართმა ფაილის ტიპი არ დააბრუნა.";
  if (!type.startsWith("image/")) {
    return type.includes("html")
      ? "ამ მისამართზე ფოტო კი არა, გვერდია — საჭიროა პირდაპირი ფაილის მისამართი."
      : `ეს ფოტო არ არის (${type.split(";")[0]}).`;
  }
  return null;
}

/** Runs the checks a few at a time, so one slow host cannot stall the chunk. */
export async function inBatches<T, R>(
  items: T[], size: number, work: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...await Promise.all(items.slice(i, i + size).map(work)));
  }
  return out;
}

