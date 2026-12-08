import "server-only";
import { AdminDbError, countAdmin, selectAdmin } from "@/lib/admin-db";

/**
 * The money modules, read across all orders (§31.3, §31.9–§31.11, §31.14).
 *
 * The order card already shows one order's payments, returns and refunds. A
 * finance question is the other way round — "what came in this week", "what do
 * we still owe" — and answering it by opening thirty order cards is why these
 * screens exist.
 *
 * Every list is a window of the newest rows plus the true total from
 * `countAdmin`, so a screen can say which it is showing.
 */

const WINDOW = 200;

export type PaymentListRow = {
  id: string;
  order_id: string;
  provider: string;
  amount: string;
  status: string;
  paid_at: string | null;
  provider_reference: string | null;
  recorded_by: string | null;
  created_at: string;
  orders: { order_number: string; contact_name: string; status: string } | null;
};

export type ReturnListRow = {
  id: string;
  order_id: string;
  status: string;
  reason: string;
  processed_by: string | null;
  created_at: string;
  orders: { order_number: string; contact_name: string } | null;
  return_items: {
    quantity: number;
    unit_price: string;
    line_total: string;
    order_items: { sku_at_purchase: string; product_name_at_purchase: string } | null;
  }[];
};

export type RefundListRow = {
  id: string;
  order_id: string;
  amount: string;
  method: string;
  reason: string;
  status: string;
  processed_by: string | null;
  created_at: string;
  orders: { order_number: string; contact_name: string } | null;
};

export type OrderItemListRow = {
  id: string;
  order_id: string;
  sku_at_purchase: string;
  product_name_at_purchase: string;
  apex_product_code: string | null;
  colour: string | null;
  quantity: number;
  unit_price_at_purchase: string;
  /** the agreed price (0037); `select=*` already carries it */
  agreed_unit_price: string | null;
  line_total: string;
  status: string;
  created_at: string;
  orders: { order_number: string; status: string; created_at: string } | null;
};

export type IntegrationLogRow = {
  id: string;
  integration_type: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  records_received: number;
  records_inserted: number;
  records_updated: number;
  records_failed: number;
  error_message: string | null;
};

export type Windowed<T> = { rows: T[]; total: number | null; error: string | null };

/**
 * One round trip for the rows, one for the count — the count fetches no rows.
 *
 * A failure is RETURNED, not swallowed. These queries embed related tables
 * (`payments?select=*,orders(…)`), and a wrong embed answers with an error,
 * which a `catch(() => [])` would render as a perfectly convincing empty
 * screen. On tables that are legitimately empty today, that is the difference
 * between "no payments yet" and "this screen has never worked".
 */
async function windowed<T>(path: string, filter: string): Promise<Windowed<T>> {
  try {
    const [rows, total] = await Promise.all([
      selectAdmin<T[]>(path),
      // honest-read-ok: a missing count is rendered as an unknown total, and
      // the rows' own failure is reported by the caller
      countAdmin(filter).catch(() => null),
    ]);
    return { rows, total, error: null };
  } catch (err) {
    return {
      rows: [],
      total: null,
      error: err instanceof AdminDbError ? err.message : "მონაცემები ვერ წაიკითხა.",
    };
  }
}

const status = (value: string | null) =>
  value ? `&status=eq.${encodeURIComponent(value)}` : "";

export function listPayments(statusFilter: string | null) {
  return windowed<PaymentListRow>(
    "payments?select=*,orders(order_number,contact_name,status)" +
      `&order=created_at.desc&limit=${WINDOW}${status(statusFilter)}`,
    `payments?select=id${status(statusFilter)}`,
  );
}

export function listReturns(statusFilter: string | null) {
  return windowed<ReturnListRow>(
    "returns?select=*,orders(order_number,contact_name)," +
      "return_items(quantity,unit_price,line_total,order_items(sku_at_purchase,product_name_at_purchase))" +
      `&order=created_at.desc&limit=${WINDOW}${status(statusFilter)}`,
    `returns?select=id${status(statusFilter)}`,
  );
}

export function listRefunds(statusFilter: string | null) {
  return windowed<RefundListRow>(
    "refunds?select=*,orders(order_number,contact_name)" +
      `&order=created_at.desc&limit=${WINDOW}${status(statusFilter)}`,
    `refunds?select=id${status(statusFilter)}`,
  );
}

/**
 * §31.3 — every line of every order, searchable by SKU.
 *
 * The question this answers is "who ordered this product", which the orders
 * screen cannot: there, a SKU is buried inside an order nobody knows the
 * number of yet.
 */
export function listOrderItems(search: string | null, itemStatus: string | null) {
  const parts = [
    "order_items?select=*,orders(order_number,status,created_at)",
    "order=created_at.desc",
    `limit=${WINDOW}`,
  ];
  const countParts = ["order_items?select=id"];
  if (itemStatus) {
    parts.push(`status=eq.${encodeURIComponent(itemStatus)}`);
    countParts.push(`status=eq.${encodeURIComponent(itemStatus)}`);
  }
  if (search && search.trim()) {
    const q = encodeURIComponent(`*${search.trim().replace(/[(),*"\\]/g, "")}*`);
    const or = `or=(sku_at_purchase.ilike.${q},product_name_at_purchase.ilike.${q},apex_product_code.ilike.${q})`;
    parts.push(or);
    countParts.push(or);
  }
  return windowed<OrderItemListRow>(parts.join("&"), countParts.join("&"));
}

/** §31.14, §45 — the whole journal, not just the five on the stock screen. */
export function listIntegrationLogs(typeFilter: string | null) {
  const filter = typeFilter
    ? `&integration_type=eq.${encodeURIComponent(typeFilter)}`
    : "";
  return windowed<IntegrationLogRow>(
    `integration_logs?select=*&order=started_at.desc&limit=${WINDOW}${filter}`,
    `integration_logs?select=id${filter}`,
  );
}

/** The distinct integration types seen so far, for the filter row. */
export function integrationTypes() {
  return selectAdmin<{ integration_type: string }[]>(
    "integration_logs?select=integration_type&order=integration_type&limit=1000",
  )
    .then((rows) => [...new Set(rows.map((r) => r.integration_type))])
    .catch(() => [] as string[]);
}
