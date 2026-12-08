import { ORDER_STATUSES, type OrderStatus } from "@/lib/order-types";

/**
 * Finding one order among all of them (owner's item 2).
 *
 * The screen used to read the newest 100 and draw the first 30, with no
 * search and no paging: an order placed two months ago was simply not
 * reachable in the admin, and „where is ENZ-10042" had no answer. This builds
 * the query that answers it.
 *
 * Pure, because a filter that quietly escapes a character wrongly would send
 * a malformed `or=(…)` to PostgREST and come back as "no orders" — which
 * looks exactly like "no orders".
 */

export const ORDERS_PER_PAGE = 25;

export type OrderFilter = {
  /** order number, phone, name, e-mail or the APEX number */
  q: string;
  status: OrderStatus | "ALL";
  page: number;
};

export const EMPTY_FILTER: OrderFilter = { q: "", status: "ALL", page: 1 };

/**
 * PostgREST reads `,` `(` `)` `.` and `*` inside `or=(…)` as syntax, so a
 * search for „(555)" would not be a search for a phone number — it would be
 * a different query. The characters are removed rather than escaped: nobody
 * types them looking for an order, and a stripped search still finds it.
 */
function clean(q: string): string {
  return q.replace(/[(),*".:\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

export function orderFilterFromParams(params: URLSearchParams): OrderFilter {
  const status = params.get("status") ?? "ALL";
  const page = Number(params.get("page")) || 1;
  return {
    q: clean(params.get("q") ?? ""),
    status: (ORDER_STATUSES as readonly string[]).includes(status)
      ? (status as OrderStatus)
      : "ALL",
    page: Math.max(1, Math.min(page, 400)),
  };
}

/** The `or=(…)` term, or "" when nothing was typed. */
function searchTerm(q: string): string {
  const cleaned = clean(q);
  if (cleaned.length < 2) return "";
  const like = encodeURIComponent(`*${cleaned}*`);
  return (
    `&or=(order_number.ilike.${like},phone.ilike.${like}` +
    `,contact_name.ilike.${like},email.ilike.${like},apex_order_number.ilike.${like})`
  );
}

function where(f: OrderFilter): string {
  return (f.status === "ALL" ? "" : `&status=eq.${f.status}`) + searchTerm(f.q);
}

/** The rows for one page, newest first. */
export function ordersQuery(f: OrderFilter): string {
  const offset = (Math.max(1, f.page) - 1) * ORDERS_PER_PAGE;
  return (
    `orders?select=*,order_items(*)${where(f)}` +
    `&order=created_at.desc&limit=${ORDERS_PER_PAGE}&offset=${offset}`
  );
}

/**
 * The same filter, asking only how many there are.
 *
 * Counted rather than inferred from the page: "showing 25" next to a total
 * of 25 would tell an admin the shop has had 25 orders in its life.
 */
export function ordersCountQuery(f: OrderFilter): string {
  return `orders?select=id${where(f)}`;
}

/** What the toolbar puts back in the URL — empty values are left out. */
export function filterToParams(f: OrderFilter): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.status !== "ALL") p.set("status", f.status);
  if (f.page > 1) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}
