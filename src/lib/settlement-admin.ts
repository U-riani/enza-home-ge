import "server-only";
import { rpcAdmin, selectAdmin } from "@/lib/admin-db";
import { groupRows, idList } from "@/lib/group-rows";

/** Payments, returns and refunds for one order (§40–§44). */

export type Settlement = {
  order_id: string;
  order_number: string;
  final_order_total: string;
  originally_paid: string;
  returned_value: string;
  refund_required: string;
  refunded_amount: string;
  outstanding_refund: string;
};

export type ReturnableLine = {
  /** carried so a whole screen of orders can be read in one query */
  order_id: string;
  order_item_id: string;
  sku_at_purchase: string;
  product_name_at_purchase: string;
  ordered_quantity: number;
  returned_quantity: number;
  returnable_quantity: number;
  unit_price_at_purchase: string;
};

export type PaymentRow = {
  id: string; order_id: string; provider: string; amount: string; status: string;
  paid_at: string | null; provider_reference: string | null; recorded_by: string | null;
};

export type RefundRow = {
  id: string; order_id: string; amount: string; method: string; reason: string;
  status: string; processed_by: string | null; created_at: string;
};

export function settlements(orderIds: string[]) {
  if (orderIds.length === 0) return Promise.resolve([] as Settlement[]);
  return selectAdmin<Settlement[]>(
    `v_order_settlement?select=*&order_id=in.(${idList(orderIds)})`,
  );
}

/**
 * The same three reads for a whole screen of orders, one query each.
 *
 * Thirty orders used to cost thirty queries apiece. `settlements()` above was
 * already batched; these follow it, and the rows are grouped by order here
 * rather than in the page.
 */
export async function returnableLinesFor(orderIds: string[]) {
  if (orderIds.length === 0) return {} as Record<string, ReturnableLine[]>;
  const rows = await selectAdmin<ReturnableLine[]>(
    `v_order_item_returns?order_id=in.(${idList(orderIds)})` +
      "&select=*&order=product_name_at_purchase&limit=2000",
  );
  return groupRows(rows, (r) => r.order_id);
}

export async function paymentsFor(orderIds: string[]) {
  if (orderIds.length === 0) return {} as Record<string, PaymentRow[]>;
  const rows = await selectAdmin<PaymentRow[]>(
    `payments?order_id=in.(${idList(orderIds)})&select=*&order=created_at&limit=2000`,
  );
  return groupRows(rows, (r) => r.order_id);
}

export async function refundsFor(orderIds: string[]) {
  if (orderIds.length === 0) return {} as Record<string, RefundRow[]>;
  const rows = await selectAdmin<RefundRow[]>(
    `refunds?order_id=in.(${idList(orderIds)})&select=*&order=created_at&limit=2000`,
  );
  return groupRows(rows, (r) => r.order_id);
}

export function recordPayment(orderId: string, method: string, amount: number, reference: string, by: string) {
  return rpcAdmin<string>("record_payment", {
    p_order: orderId, p_method: method, p_amount: amount, p_reference: reference, p_by: by,
  });
}

export function recordReturn(
  orderId: string,
  items: { order_item_id: string; quantity: number }[],
  reason: string,
  by: string,
) {
  return rpcAdmin<string>("record_return", {
    p_order: orderId, p_items: items, p_reason: reason, p_by: by,
  });
}

export function recordRefund(orderId: string, amount: number, method: string, reason: string, by: string) {
  return rpcAdmin<string>("record_refund", {
    p_order: orderId, p_amount: amount, p_method: method, p_reason: reason, p_by: by,
  });
}
