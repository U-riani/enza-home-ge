/**
 * server-only because this module reads BLOB_READ_WRITE_TOKEN. Without the
 * marker a client component could import it, the token would be `undefined`
 * in the browser, and every call would fail with no indication why — the same
 * shape as the PAYMENT_PROVIDER defect (`tests/client-env.sh`).
 */
import "server-only";
import { put } from "@vercel/blob";

/**
 * The private JSON this site keeps in Vercel Blob.
 *
 * One map lives here now — slot → URL for the owner's replaced editorial
 * photographs (`data/media/current.json`). The uploaded pictures themselves
 * are public objects; this map is private, and it is written through the
 * atomic path below so a half-written map can never be read.
 *
 * It used to hold three published business datasets as well. That path was
 * retired: prices moved to Supabase, and stock and MTS/MTO come from the APEX
 * integration, so nothing wrote or read those keys any more — while the root
 * layout went on fetching two of them on every page render.
 */

export const BLOB_CONFIGURED = Boolean(process.env.BLOB_READ_WRITE_TOKEN);

/**
 * The credential every call here must carry, explicitly.
 *
 * 🔴 PROVED BY EXPERIMENT, after the owner saw „Failed to fetch blob: 400"
 * on /admin/media while uploading worked: the SDK picks its credentials in
 * this order — an explicit `token`, then **OIDC** (`VERCEL_OIDC_TOKEN` plus
 * `BLOB_STORE_ID`), then `BLOB_READ_WRITE_TOKEN`. On Vercel BOTH of the OIDC
 * pieces exist, so a read with no token took the OIDC path and failed, while
 * `put()` never consults OIDC at all and kept working. Reads and writes were
 * using different credentials against the same store.
 *
 * Passing the token makes that impossible: one credential, both directions.
 */
function blobToken(): string | undefined {
  return process.env.BLOB_READ_WRITE_TOKEN || undefined;
}

/**
 * Which store this deployment writes to, as it appears in a blob hostname.
 *
 * Taken from the TOKEN, not from `BLOB_STORE_ID`: the token is what the
 * upload ticket was issued with, so it is the only id guaranteed to match
 * the file that was just uploaded. (`vercel_blob_rw_<storeId>_<secret>`; the
 * hostname is that id in lower case — verified against a real store.)
 * `BLOB_STORE_ID` is the fallback, and a mismatch between the two is exactly
 * the kind of leftover that would otherwise reject a legitimate upload.
 *
 * Only the id is read. The secret half is never touched, logged or returned.
 */
export function ourBlobStoreId(): string | undefined {
  const parts = (process.env.BLOB_READ_WRITE_TOKEN ?? "").split("_");
  const fromToken = parts.length >= 5 ? parts[3] : "";
  const id = fromToken || (process.env.BLOB_STORE_ID ?? "");
  const clean = id.trim().replace(/^store_/i, "").toLowerCase();
  return /^[a-z0-9-]{8,}$/.test(clean) ? clean : undefined;
}

export class StorageNotConfigured extends Error {
  constructor() {
    super("BLOB_READ_WRITE_TOKEN არ არის კონფიგურირებული — მონაცემთა შენახვა შეუძლებელია.");
    this.name = "StorageNotConfigured";
  }
}

function assertConfigured() {
  if (!BLOB_CONFIGURED) throw new StorageNotConfigured();
}

/**
 * The tag every stored-JSON read is filed under, so a write can clear it.
 *
 * 🔴 WHY THIS EXISTS. The owner uploaded a banner, the admin screen showed it
 * — and the home page kept the old picture through regeneration after
 * regeneration. A DYNAMIC render read the new map; every STATIC one read an
 * empty map, because in a static render Next caches the `fetch` this read is
 * made of, and no amount of `revalidatePath` touches a cached fetch. The page
 * was rebuilt faithfully from stale data.
 *
 * So the read is tagged, and the write clears the tag.
 */
export const BLOB_JSON_TAG = "blob-json";

export type ReadState<T> =
  | { ok: true; value: T | null }
  | { ok: false; error: string };

/**
 * Reads a JSON object, saying WHICH kind of nothing came back.
 *
 * "Never written" and "the store would not answer" are different facts and
 * used to be the same `null` — a screen that says „not uploaded yet" when the
 * truth is „I cannot read your data" is the kind of lie that survives for
 * months. This is how the owner found the 400 below.
 *
 * 🔴 NOT `get(pathname, { access: "private" })`: that asks
 * `https://<store>.private.blob.vercel-storage.com/<path>` and this store
 * answers **400 Bad Request** to it — with the read-write token AND with
 * OIDC, so it is not a credential problem. Uploading never noticed, because
 * `put()` uses a different endpoint: files went in and nothing came back out.
 *
 * The object is written public with no random suffix, so its address is
 * known exactly and a plain `fetch` is enough — no SDK, no second round trip,
 * and a cache entry this project controls.
 */
export async function readJsonState<T>(pathname: string): Promise<ReadState<T>> {
  assertConfigured();
  const store = ourBlobStoreId();
  if (!store) return { ok: false, error: "საცავის იდენტიფიკატორი ვერ წაიკითხა" };

  const url = `https://${store}.public.blob.vercel-storage.com/${pathname}`;
  try {
    const res = await fetch(url, {
      // cached in a static render like any other fetch, and cleared the
      // moment something is written — see `BLOB_JSON_TAG`
      next: { tags: [BLOB_JSON_TAG], revalidate: 300 },
    });
    // never written is an answer, not a failure
    if (res.status === 404) return { ok: true, value: null };
    if (!res.ok) return { ok: false, error: `${res.status} ${res.statusText} (${url})` };
    return { ok: true, value: (await res.json()) as T };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * The same read for the pages a customer sees, which must never break.
 *
 * Returns null either way, and says so in the server log — so a storage
 * failure is visible somewhere even though the page quietly carries on with
 * its defaults.
 */
export async function readJson<T>(pathname: string): Promise<T | null> {
  const state = await readJsonState<T>(pathname);
  if (state.ok) return state.value;
  console.error(`[blob] ${pathname} could not be read: ${state.error}`);
  return null;
}

export async function writeJson(pathname: string, value: unknown): Promise<void> {
  assertConfigured();
  await put(pathname, JSON.stringify(value), {
    token: blobToken(),
    /**
     * Public, because the private surface does not answer on this store (see
     * `readJsonState`) and because there is nothing here to protect: this map
     * holds the URLs of pictures the site already shows to everybody. The
     * business datasets that WERE private are gone — see this file's header.
     */
    access: "public",
    contentType: "application/json",
    // one logical key per path: overwriting is how activation happens
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 0,
  });
}

