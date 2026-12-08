import "server-only";
import type { RequestItem, RequestStatus, SalesRequest, SalesRequestInput } from "@/lib/request-types";
import {
  EMPTY_REQUEST_FILTER, requestsCountQuery, requestsQuery, type RequestFilter,
} from "@/lib/requests-query";

export {
  REQUEST_STATUSES, STATUS_LABEL,
} from "@/lib/request-types";
export type {
  RequestStatus, RequestItem, SalesRequest, SalesRequestInput,
} from "@/lib/request-types";

/**
 * Customer callback requests — the thing the storefront collects and the sales
 * team acts on.
 *
 * Before this module the request form wrote to the visitor's own localStorage
 * and handed back an invented reference. Everything here exists so that a
 * customer who is told "we will call you back" is actually recorded somewhere
 * the owner can see.
 *
 * Two keys are used, deliberately:
 *
 *   • the ANON key writes. It is public, so the table's RLS lets it do exactly
 *     one thing — insert a NEW request — and nothing else. It cannot read a
 *     single phone number back.
 *
 *   • the SERVICE ROLE key reads and updates, for the admin screen behind the
 *     admin password. It never leaves the server, and when it is not
 *     configured the admin screen says so rather than failing quietly.
 */

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const REQUESTS_READABLE = Boolean(URL_ && SERVICE);

function trim(value: string | undefined | null, max: number): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  return v.slice(0, max);
}

export type SubmitResult =
  | { ok: true; reference: string }
  | { ok: false; error: string; rateLimited?: boolean };

/**
 * Records a request and returns the reference the customer is shown.
 *
 * The insert goes through `submit_sales_request()` (migration 0007) rather
 * than straight at the table: the public key has no write of its own any more.
 * The function enforces the per-address quota, collapses a double-clicked form
 * into one request, and generates the reference — all in one statement, so two
 * simultaneous submissions cannot slip past a check that happened earlier.
 *
 * `ip` is used for counting and is never stored: the function hashes it with a
 * salt only it can read, and the raw address never reaches a column.
 */
export async function submitRequest(
  input: SalesRequestInput,
  ip?: string | null,
): Promise<SubmitResult> {
  if (!URL_ || !ANON) return { ok: false, error: "საცავი არ არის კონფიგურირებული." };

  const fullName = trim(input.fullName, 120);
  const phone = trim(input.phone, 32);
  if (!fullName || fullName.length < 2) return { ok: false, error: "მიუთითეთ სახელი." };
  if (!phone || phone.length < 5) return { ok: false, error: "მიუთითეთ ტელეფონის ნომერი." };
  if (input.items.length === 0) return { ok: false, error: "პროდუქტი არ არის მითითებული." };

  const items = input.items.slice(0, 50).map((i) => ({
    sku: String(i.sku).slice(0, 40),
    name: String(i.name).slice(0, 200),
    quantity: Math.max(1, Math.min(Math.trunc(i.quantity) || 1, 99)),
    color: trim(i.color, 60),
    unitPrice: typeof i.unitPrice === "number" && Number.isFinite(i.unitPrice) ? i.unitPrice : null,
    url: trim(i.url, 300),
  }));

  const payload = {
    kind: input.kind,
    product_id: input.productId ?? null,
    items,
    full_name: fullName,
    phone,
    email: trim(input.email, 160),
    comment: trim(input.comment, 2000),
    availability_state: trim(input.availabilityState, 40),
    lead_time: trim(input.leadTime, 60),
    price_known: input.priceKnown,
    total_price: typeof input.totalPrice === "number" && Number.isFinite(input.totalPrice)
      ? input.totalPrice
      : null,
    source_url: trim(input.sourceUrl, 300),
  };

  let res: Response;
  try {
    res = await fetch(`${URL_}/rest/v1/rpc/submit_sales_request`, {
      method: "POST",
      headers: {
        apikey: ANON,
        Authorization: `Bearer ${ANON}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p: payload, p_ip: ip ?? null }),
      cache: "no-store",
    });
  } catch {
    return { ok: false, error: "კავშირი ვერ შედგა — სცადეთ თავიდან." };
  }

  const text = await res.text();
  if (!res.ok) {
    if (text.includes("RATE_LIMITED")) {
      return {
        ok: false,
        rateLimited: true,
        error: "მოთხოვნები ზედიზედ გაიგზავნა. გთხოვთ, სცადოთ ცოტა ხანში ან დაგვირეკოთ.",
      };
    }
    return { ok: false, error: "მოთხოვნის გაგზავნა ვერ მოხერხდა — სცადეთ თავიდან." };
  }

  // the function returns the reference as a JSON string
  const reference = String(JSON.parse(text) ?? "").trim();
  if (!reference) return { ok: false, error: "მოთხოვნის გაგზავნა ვერ მოხერხდა — სცადეთ თავიდან." };
  return { ok: true, reference };
}

// ------------------------------------------------------------------ admin side

type Row = {
  id: string; reference: string; kind: "PRODUCT" | "CART"; status: RequestStatus;
  product_id: string | null; items: RequestItem[]; full_name: string; phone: string;
  email: string | null; comment: string | null; availability_state: string | null;
  lead_time: string | null; price_known: boolean; total_price: string | null;
  source_url: string | null; assigned_to: string | null; sales_comment: string | null;
  phone_verified_at: string | null; created_at: string; updated_at: string;
};

function toRequest(r: Row): SalesRequest {
  return {
    id: r.id,
    reference: r.reference,
    kind: r.kind,
    status: r.status,
    productId: r.product_id,
    items: Array.isArray(r.items) ? r.items : [],
    fullName: r.full_name,
    phone: r.phone,
    email: r.email ?? undefined,
    comment: r.comment ?? undefined,
    availabilityState: r.availability_state,
    leadTime: r.lead_time,
    priceKnown: r.price_known,
    totalPrice: r.total_price === null ? null : Number(r.total_price),
    sourceUrl: r.source_url,
    assignedTo: r.assigned_to,
    salesComment: r.sales_comment,
    phoneVerifiedAt: r.phone_verified_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/**
 * Reads requests for the admin screen.
 *
 * Returns null — not an empty list — when the service role key is missing, so
 * the screen can say "not configured" instead of "no requests", which would be
 * a lie that costs the owner customers.
 */
export type RequestsRead =
  | { ok: true; requests: SalesRequest[] }
  /** the service key is missing — the screen can say what to add */
  | { ok: false; reason: "not-configured" }
  /** the key is there and the read still failed — say WHY, not "no requests" */
  | { ok: false; reason: "failed"; error: string };

/**
 * Reads requests for the admin screen.
 *
 * 🔴 It used to return `null` for BOTH "no service key" and "the read failed",
 * and the screen printed „წაკითხვა არ არის კონფიგურირებული" either way. That
 * is the same lie the media screen told before it was fixed: a configured shop
 * whose query is malformed would be told to add a key it already has, while
 * the real reason — the one on the server — was thrown away. Found when this
 * screen claimed to be unconfigured in a process where the admin database was
 * demonstrably working.
 */
export async function listRequests(
  filter: RequestFilter = EMPTY_REQUEST_FILTER,
): Promise<RequestsRead> {
  if (!REQUESTS_READABLE) return { ok: false, reason: "not-configured" };
  try {
    const res = await fetch(`${URL_}/rest/v1/${requestsQuery(filter)}`, {
      headers: { apikey: SERVICE!, Authorization: `Bearer ${SERVICE!}` },
      cache: "no-store",
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, reason: "failed", error: `${res.status} ${body.slice(0, 160)}` };
    }
    return { ok: true, requests: ((await res.json()) as Row[]).map(toRequest) };
  } catch (err) {
    return {
      ok: false, reason: "failed",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function countRequests(
  filter: RequestFilter = EMPTY_REQUEST_FILTER,
): Promise<number | null> {
  if (!REQUESTS_READABLE) return null;
  try {
    const res = await fetch(`${URL_}/rest/v1/${requestsCountQuery(filter)}&limit=1`, {
      headers: {
        apikey: SERVICE!, Authorization: `Bearer ${SERVICE!}`,
        Prefer: "count=exact", Range: "0-0",
      },
      cache: "no-store",
    });
    const range = res.headers.get("content-range");
    const total = range?.split("/")[1];
    return total && total !== "*" ? Number(total) : null;
  } catch {
    return null;
  }
}

export async function setRequestStatus(
  id: string,
  status: RequestStatus,
  salesComment?: string,
): Promise<boolean> {
  if (!REQUESTS_READABLE) return false;
  const patch: Record<string, unknown> = { status };
  if (salesComment !== undefined) patch.sales_comment = trim(salesComment, 2000);
  try {
    const res = await fetch(`${URL_}/rest/v1/special_order_requests?id=eq.${id}`, {
      method: "PATCH",
      headers: {
        apikey: SERVICE!,
        Authorization: `Bearer ${SERVICE!}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(patch),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}
