import { ORDER_STATUSES, type OrderStatus } from "@/lib/order-types";

/**
 * The same statuses (§27), said to the person who placed the order.
 *
 * The admin labels cannot be reused: they name APEX, which is the owner's ERP
 * and none of a customer's business — „APEX-ის შემოწმება" on a customer's
 * screen is both jargon and an internal detail. These say what stage the order
 * is at and nothing more: no dates, no promises about delivery, because
 * nothing in the order carries either.
 */
export const CUSTOMER_STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: "მიღებულია",
  PENDING_APEX_CHECK: "მუშავდება",
  CUSTOMER_CONTACT_REQUIRED: "დაგიკავშირდებით",
  AWAITING_CUSTOMER_DECISION: "თქვენი პასუხის მოლოდინში",
  MODIFIED: "შეცვლილია",
  READY_FOR_APEX: "მუშავდება",
  CREATED_IN_APEX: "დადასტურებულია",
  PROCESSING: "მზადდება",
  COMPLETED: "დასრულებულია",
  CANCELLED: "გაუქმებულია",
  PARTIALLY_CANCELLED: "ნაწილობრივ გაუქმებულია",
  REFUNDED: "თანხა დაბრუნებულია",
  PARTIALLY_REFUNDED: "თანხა ნაწილობრივ დაბრუნებულია",
};

/** Closed orders are drawn quietly; everything else is still in progress. */
export const CLOSED_STATUSES: readonly OrderStatus[] = [
  "COMPLETED", "CANCELLED", "REFUNDED",
];

export function isClosed(status: string): boolean {
  return CLOSED_STATUSES.includes(status as OrderStatus);
}

/**
 * A status the database allows but this map has not been taught yet.
 *
 * `orders_status_known` is a CHECK constraint, so a new status can only arrive
 * through a migration — and then this map has to be updated with it. Showing
 * the raw code is better than showing nothing, and the test below fails first.
 */
export function customerStatus(status: string): string {
  return CUSTOMER_STATUS_LABEL[status as OrderStatus] ?? status;
}

/** Every status the database accepts must have a customer wording. */
export const UNLABELLED = ORDER_STATUSES.filter((s) => !CUSTOMER_STATUS_LABEL[s]);
