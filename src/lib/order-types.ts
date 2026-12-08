/**
 * Order vocabulary — statuses and their Georgian labels.
 *
 * Split from `orders-admin.ts` for the same reason the request statuses were:
 * that module is `server-only`, and the admin table that renders these is a
 * client component.
 */

export const ORDER_STATUSES = [
  "NEW", "PENDING_APEX_CHECK", "CUSTOMER_CONTACT_REQUIRED", "AWAITING_CUSTOMER_DECISION",
  "MODIFIED", "READY_FOR_APEX", "CREATED_IN_APEX", "PROCESSING", "COMPLETED",
  "CANCELLED", "PARTIALLY_CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: "ახალი",
  PENDING_APEX_CHECK: "APEX-ის შემოწმება",
  CUSTOMER_CONTACT_REQUIRED: "კლიენტთან დაკავშირება",
  AWAITING_CUSTOMER_DECISION: "კლიენტის პასუხის მოლოდინში",
  MODIFIED: "შეცვლილი",
  READY_FOR_APEX: "APEX-ისთვის მზადაა",
  CREATED_IN_APEX: "APEX-ში შექმნილია",
  PROCESSING: "მუშავდება",
  COMPLETED: "დასრულდა",
  CANCELLED: "გაუქმდა",
  PARTIALLY_CANCELLED: "ნაწილობრივ გაუქმდა",
  REFUNDED: "დაბრუნდა თანხა",
  PARTIALLY_REFUNDED: "ნაწილობრივ დაბრუნდა",
};


/**
 * §25: the statuses whose lines the website may no longer touch. Once APEX
 * holds the order the ERP is the record, and once it is finished or refunded
 * an edit would rewrite history instead of correcting it. The database's
 * `edit_order_items` raises `ORDER_LOCKED` for exactly this list — this copy
 * only lets the screen stop offering what would be refused.
 */
export const ORDER_EDIT_LOCKED: readonly OrderStatus[] = [
  "CREATED_IN_APEX", "PROCESSING", "COMPLETED", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED",
];

export const canEditOrderItems = (status: OrderStatus) => !ORDER_EDIT_LOCKED.includes(status);
