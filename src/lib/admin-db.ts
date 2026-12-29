import "server-only";

/**
 * Supabase access for the admin screens.
 *
 * The service role bypasses row level security, so this module exists only
 * on the server; protected callers must check active staff permissions before
 * reading or writing. When the key is missing every call reports that plainly
 * rather than returning an empty result that reads like "nothing there".
 */

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const ADMIN_DB_READY = Boolean(URL_ && SERVICE);

export class AdminDbError extends Error {}

function headers(extra: Record<string, string> = {}) {
  return {
    apikey: SERVICE!,
    Authorization: `Bearer ${SERVICE!}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  if (!ADMIN_DB_READY) {
    throw new AdminDbError("SUPABASE_SERVICE_ROLE_KEY არ არის კონფიგურირებული.");
  }
  let res: Response;
  try {
    res = await fetch(`${URL_}/rest/v1/${path}`, { ...init, cache: "no-store" });
  } catch {
    throw new AdminDbError("ბაზასთან კავშირი ვერ შედგა.");
  }
  const text = await res.text();
  if (!res.ok) {
    // the database's own message is the useful one for an admin
    throw new AdminDbError(text.slice(0, 400) || `ბაზამ დააბრუნა ${res.status}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

export function selectAdmin<T>(path: string): Promise<T> {
  return request<T>(path, { method: "GET", headers: headers() });
}

/**
 * The tag that invalidates the cached catalogue reads below.
 *
 * Every admin route that changes a product, a category or an import calls
 * `revalidateTag` with it, so an edit is visible on the finder immediately
 * rather than after the window expires.
 */
export const ADMIN_CATALOGUE_TAG = "admin-catalogue";

/**
 * A read whose answer may be reused for a few seconds.
 *
 * MEASURED, which is why this exists: the product finder reads the whole
 * catalogue — ~4,355 rows over five requests, 1.5 MB, **2.7 seconds** — and
 * the owner uses it by clicking filter chips, each click being a fresh server
 * render. Paying three seconds per click makes the screen feel broken.
 *
 * Bounded and self-healing on purpose. The window is short, the tag clears it
 * on every write that could change the list, and a stale answer is a list that
 * is a minute old — never a stale EDITING form, because `productForEdit` is an
 * uncached read and the editor always shows the row as it is now.
 *
 * Not used for orders, money or stock: there a minute-old answer is a wrong
 * answer, and those screens read a window rather than the whole table anyway.
 */
export async function selectAllAdminCached<T>(
  path: string,
  order: string,
  ttl: number,
  tag: string,
  pageSize = 1000,
): Promise<T[]> {
  if (!ADMIN_DB_READY) {
    throw new AdminDbError("SUPABASE_SERVICE_ROLE_KEY არ არის კონფიგურირებული.");
  }
  const rows: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const url =
      `${URL_}/rest/v1/${path}&order=${order}&limit=${pageSize}&offset=${offset}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: "GET",
        headers: headers(),
        next: { revalidate: ttl, tags: [tag] },
      });
    } catch {
      throw new AdminDbError("ბაზასთან კავშირი ვერ შედგა.");
    }
    const text = await res.text();
    if (!res.ok) {
      throw new AdminDbError(text.slice(0, 400) || `ბაზამ დააბრუნა ${res.status}`);
    }
    const page = (text ? JSON.parse(text) : []) as T[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
    if (rows.length > 500_000) {
      throw new AdminDbError(`${path}: over 500,000 rows — refusing to keep paging`);
    }
  }
}

/**
 * Every row, fetched a page at a time.
 *
 * `selectAdmin` is capped by PostgREST's own `max-rows` (1,000 on Supabase)
 * and says nothing about it: asking for `limit=10000` returns 1,000 rows and
 * HTTP 200. The daily sync read the catalogue that way and refreshed 482 of
 * 10,479 stock rows while reporting SUCCESS — the figures in its own response
 * were the only sign.
 *
 * `order=` is required and must end in a UNIQUE column. Paging by offset over
 * a non-unique order silently drops and repeats rows, which this project has
 * already paid for once in the storefront reader.
 */
export async function selectAllAdmin<T>(
  path: string,
  order: string,
  pageSize = 1000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await selectAdmin<T[]>(
      `${path}&order=${order}&limit=${pageSize}&offset=${offset}`,
    );
    rows.push(...page);
    if (page.length < pageSize) return rows;
    // a runaway loop against a growing table would be worse than a short read
    if (rows.length > 500_000) {
      throw new AdminDbError(`${path}: over 500,000 rows — refusing to keep paging`);
    }
  }
}

/**
 * How many rows there are in total, not how many were fetched.
 *
 * A list screen shows a window — the newest 200 — and a figure computed from
 * that window is not the figure the admin thinks it is. This asks PostgREST
 * for the real count (`Content-Range: 0-0/412`) and fetches no rows while
 * doing it, so the screen can say "200 of 412" instead of implying 200.
 */
export async function countAdmin(path: string): Promise<number | null> {
  if (!ADMIN_DB_READY) return null;
  let res: Response;
  try {
    res = await fetch(`${URL_}/rest/v1/${path}`, {
      method: "GET",
      headers: headers({ Prefer: "count=exact", "Range-Unit": "items", Range: "0-0" }),
      cache: "no-store",
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const total = res.headers.get("content-range")?.split("/")[1];
  const n = Number(total);
  return Number.isFinite(n) ? n : null;
}

export function insertAdmin<T>(table: string, rows: unknown, returning = false): Promise<T> {
  return request<T>(table, {
    method: "POST",
    headers: headers({ Prefer: returning ? "return=representation" : "return=minimal" }),
    body: JSON.stringify(rows),
  });
}

export function updateAdmin<T>(path: string, patch: unknown, returning = false): Promise<T> {
  return request<T>(path, {
    method: "PATCH",
    headers: headers({ Prefer: returning?"return=representation":"return=minimal" }),
    body: JSON.stringify(patch),
  });
}

/**
 * Deletes rows — and refuses to delete a table.
 *
 * PostgREST treats `DELETE /product_colors` with no filter as "every row",
 * which is one forgotten query string away from an empty catalogue. The guard
 * is here rather than at each call site because the call sites are where the
 * mistake gets made.
 */
export function deleteAdmin(path: string): Promise<null> {
  if (!/[?&][a-z_]+=/i.test(path)) {
    throw new AdminDbError(`უფილტრო წაშლა აკრძალულია: ${path}`);
  }
  return request<null>(path, { method: "DELETE", headers: headers({ Prefer: "return=minimal" }) });
}

export function rpcAdmin<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  return request<T>(`rpc/${fn}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(args),
  });
}
