import "server-only";
import { countAdmin, rpcAdmin, selectAdmin } from "@/lib/admin-db";
import type { OrderStatus } from "@/lib/order-types";
import type { ItemChange } from "@/lib/order-edit";
import {
  EMPTY_FILTER, ordersCountQuery, ordersQuery, type OrderFilter,
} from "@/lib/orders-query";
import { groupRows, idList } from "@/lib/group-rows";

export { ORDER_STATUSES, ORDER_STATUS_LABEL } from "@/lib/order-types";
export type { OrderStatus };

export type OrderItem = {
  id: string;
  sku_at_purchase: string;
  product_name_at_purchase: string;
  apex_product_code: string | null;
  colour: string | null;
  /**
   * Which size was bought (0041), as the shop showed it that day.
   *
   * NULL for the greater part of the catalogue, which has no size at
   * all — and for every order placed before 2026-12-02, when nothing
   * recorded it.
   */
  size_at_purchase: string | null;
  quantity: number;
  /** the published figure, never overwritten (§36, 0037) */
  unit_price_at_purchase: string;
  /** the price agreed with this customer, or null when the published one applies */
  agreed_unit_price: string | null;
  agreed_price_at: string | null;
  agreed_price_by: string | null;
  agreed_price_reason: string | null;
  line_total: string;
  status: string;
};

export type Order = {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_method: string;
  payment_status: string;
  contact_name: string;
  phone: string;
  email: string | null;
  phone_verified_at: string | null;
  delivery_city: string | null;
  delivery_address: string | null;
  note: string | null;
  subtotal: string;
  delivery_cost: string;
  total: string;
  apex_order_number: string | null;
  /** the responsible consultant (0032) — not whoever last clicked */
  consultant_email: string | null;
  consultant_name: string | null;
  consultant_set_at: string | null;
  created_in_apex_at: string | null;
  created_in_apex_by: string | null;
  cancelled_reason: string | null;
  created_at: string;
  order_items: OrderItem[];
};

/**
 * One page of orders, filtered (owner's item 2).
 *
 * This used to read the newest 100 unconditionally while the screen drew the
 * first 30, so an order older than that was unreachable and there was nothing
 * to search with. The query itself is built in `orders-query.ts`, where it is
 * tested — a filter that escapes a character wrongly returns "no orders",
 * which looks exactly like an empty shop.
 */
export function listOrders(filter: OrderFilter = EMPTY_FILTER) {
  return selectAdmin<Order[]>(ordersQuery(filter));
}

/** How many orders match the filter in total, not how many are on this page. */
export function countOrders(filter: OrderFilter = EMPTY_FILTER) {
  return countAdmin(ordersCountQuery(filter));
}

export function getOrder(id: string) {
  return selectAdmin<Order[]>(`orders?id=eq.${id}&select=*,order_items(*)`).then((r) => r[0] ?? null);
}

/** Open holds for an order, so the screen can show what stock is still tied up. */
export function orderReservations(orderId: string) {
  return selectAdmin<{ id: string; quantity: number; status: string }[]>(
    `inventory_reservations?order_id=eq.${orderId}&select=id,quantity,status`,
  );
}

export type HistoryRow = {
  entity_id: string;
  action: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  changed_by: string | null;
  reason: string | null;
  changed_at: string;
};

/**
 * The trail of every order on the screen, in ONE query.
 *
 * It used to be one query per order, and the screen also fetched payments,
 * refunds and returnable lines the same way: thirty orders cost about 120
 * round trips to a database in another region. Four batched reads replace
 * them, and the rows are grouped here.
 */
export async function historiesFor(orderIds: string[]): Promise<Record<string, HistoryRow[]>> {
  if (orderIds.length === 0) return {};
  const rows = await selectAdmin<HistoryRow[]>(
    `audit_log?entity_type=eq.order&entity_id=in.(${idList(orderIds)})` +
      "&select=entity_id,action,field,old_value,new_value,changed_by,reason,changed_at" +
      "&order=changed_at&limit=2000",
  );
  return groupRows(rows, (r) => r.entity_id);
}

export function setStatus(orderId: string, status: OrderStatus, by: string, reason: string) {
  return rpcAdmin("set_order_status", {
    p_order: orderId, p_status: status, p_by: by, p_reason: reason,
  });
}

/**
 * Names the consultant responsible for an order (owner's request, 2026-11-13).
 *
 * Only the e-mail is sent: the display name is read from the staff row inside
 * the database, so the column cannot fill with three spellings of one person
 * and stop being countable.
 */
export function setConsultant(orderId: string, email: string, by: string) {
  return rpcAdmin("set_order_consultant", {
    p_order: orderId, p_email: email, p_by: by,
  });
}

export function setApexNumber(orderId: string, number: string, by: string) {
  return rpcAdmin("set_apex_order_number", { p_order: orderId, p_number: number, p_by: by });
}

/** §25 — changing what was ordered. Pricing and the guards stay in the database. */
export function editOrderItems(
  orderId: string, changes: ItemChange[], reason: string, by: string,
) {
  return rpcAdmin<{
    changed: number; removed: number; added: number;
    total_before: string; total_after: string;
  }>("edit_order_items", {
    p_order: orderId, p_changes: changes, p_reason: reason, p_by: by,
  });
}

/**
 * The price a consultant agreed with a customer, on one line (0037).
 *
 * 🔴 THE FIGURE IS SENT, NOT THE TOTAL. The line total and the order total are
 * recomputed in the database from this price and the quantity, under a check
 * constraint that states the relation — so a total that disagrees with its
 * lines cannot be written, by this path or any other. The original stays in
 * `unit_price_at_purchase`.
 */
export function setOrderItemPrice(
  orderId: string, itemId: string, price: number, reason: string, by: string,
) {
  return rpcAdmin<AgreedPriceResult>("set_order_item_price", {
    p_order: orderId, p_item: itemId, p_price: price, p_reason: reason, p_by: by,
  });
}

/** Back to the published price — logged like the change that put it there. */
export function clearOrderItemPrice(
  orderId: string, itemId: string, reason: string, by: string,
) {
  return rpcAdmin<AgreedPriceResult>("clear_order_item_price", {
    p_order: orderId, p_item: itemId, p_reason: reason, p_by: by,
  });
}

export type AgreedPriceResult = {
  original_unit_price: string;
  previous_unit_price: string;
  agreed_unit_price: string | null;
  quantity: number;
  line_total: string;
  total_before: string;
  total_after: string;
};

/** §25 — the contact and the address. A changed phone loses its verification. */
export function editOrderDelivery(
  orderId: string, fields: Record<string, string>, reason: string, by: string,
) {
  return rpcAdmin<null>("edit_order_delivery", {
    p_order: orderId, p_fields: fields, p_reason: reason, p_by: by,
  });
}
