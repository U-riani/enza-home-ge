import { REQUEST_STATUSES, type RequestStatus } from "@/lib/request-types";

/**
 * Finding one sales request among all of them.
 *
 * These are the leads: a person who asked to be called back about a sofa. The
 * screen read the newest 200 with no search, no status filter and no second
 * page — so „which requests are still unanswered" and „what did ეკა ask for
 * last month" had no answer, and a lead that scrolled past 200 was gone.
 *
 * The same shape as `orders-query.ts`, and pure for the same reason: a filter
 * that escapes a character wrongly sends a malformed `or=(…)` to PostgREST,
 * which comes back as "no requests" — indistinguishable from an honest empty
 * screen.
 */

export const REQUESTS_PER_PAGE = 25;

export type RequestFilter = {
  /** reference, name, phone, e-mail */
  q: string;
  status: RequestStatus | "ALL";
  /** only the ones nobody has answered yet */
  openOnly: boolean;
  page: number;
};

export const EMPTY_REQUEST_FILTER: RequestFilter = {
  q: "", status: "ALL", openOnly: false, page: 1,
};

/** The statuses that still need somebody to act. */
export const OPEN_STATUSES: RequestStatus[] = [
  "NEW", "CONTACTED", "CUSTOMER_INTERESTED", "ORDERED_FROM_VENDOR", "ARRIVED",
];

function clean(q: string): string {
  return q.replace(/[(),*".:\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

export function requestFilterFromParams(params: URLSearchParams): RequestFilter {
  const status = params.get("status") ?? "ALL";
  return {
    q: clean(params.get("q") ?? ""),
    status: (REQUEST_STATUSES as readonly string[]).includes(status)
      ? (status as RequestStatus)
      : "ALL",
    openOnly: params.get("open") === "1",
    page: Math.max(1, Math.min(Number(params.get("page")) || 1, 400)),
  };
}

function where(f: RequestFilter): string {
  let out = "";
  if (f.status !== "ALL") out += `&status=eq.${f.status}`;
  else if (f.openOnly) out += `&status=in.(${OPEN_STATUSES.join(",")})`;
  const term = clean(f.q);
  if (term.length >= 2) {
    const like = encodeURIComponent(`*${term}*`);
    out +=
      `&or=(reference.ilike.${like},full_name.ilike.${like}` +
      `,phone.ilike.${like},email.ilike.${like})`;
  }
  return out;
}

export function requestsQuery(f: RequestFilter): string {
  const offset = (Math.max(1, f.page) - 1) * REQUESTS_PER_PAGE;
  return (
    `special_order_requests?select=*${where(f)}` +
    `&order=created_at.desc&limit=${REQUESTS_PER_PAGE}&offset=${offset}`
  );
}

/** The same filter, asking only how many there are. */
export function requestsCountQuery(f: RequestFilter): string {
  return `special_order_requests?select=id${where(f)}`;
}

export function requestFilterToParams(f: RequestFilter): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.status !== "ALL") p.set("status", f.status);
  if (f.openOnly) p.set("open", "1");
  if (f.page > 1) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}
