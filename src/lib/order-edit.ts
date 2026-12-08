/**
 * §25 — what an edit request may contain.
 *
 * Kept away from the route handler so it can be tested without a server: the
 * shape of these two payloads is the only place the website decides anything
 * about an edit. Everything else — pricing an added line, the reason, the
 * locked statuses, the returned-quantity floor — is decided in the database.
 */

export type ItemChange =
  | { order_item_id: string; quantity: number }
  | { sku: string; quantity: number };

/** The fields `edit_order_delivery` accepts. Anything else is ignored. */
export const DELIVERY_FIELDS = [
  "contact_name", "phone", "email", "delivery_city", "delivery_address", "note",
] as const;

/** The database's own refusals, in words the sales team can act on. */
export const EDIT_MESSAGES: Record<string, string> = {
  REASON_REQUIRED: "მიზეზი სავალდებულოა.",
  NO_CHANGES: "ცვლილება არ არის.",
  ORDER_NOT_FOUND: "შეკვეთა ვერ მოიძებნა.",
  ORDER_LOCKED:
    "შეკვეთა უკვე APEX-შია შექმნილი ან დასრულებულია — პოზიციები აღარ იცვლება. " +
    "თანხის დასაბრუნებლად გამოიყენეთ დაბრუნება.",
  ITEM_NOT_IN_ORDER: "პოზიცია ამ შეკვეთას არ ეკუთვნის.",
  ITEM_NOT_ORDERABLE:
    "ამ SKU-ს გამოქვეყნებული ფასი არ აქვს — ფასის გარეშე პოზიცია ვერ დაემატება.",
  BELOW_RETURNED_QUANTITY: "რაოდენობა უკვე დაბრუნებულზე ნაკლები ვერ იქნება.",
};

/**
 * A quantity of 0 is meaningful — it removes a line — so only an existing
 * line may carry it; an added line with no quantity is nothing at all.
 */
export function normaliseItemChanges(raw: unknown): ItemChange[] {
  if (!Array.isArray(raw)) return [];
  const out: ItemChange[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const c = entry as { order_item_id?: unknown; sku?: unknown; quantity?: unknown };
    const quantity = Number(c.quantity);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) continue;
    if (typeof c.order_item_id === "string" && c.order_item_id.trim()) {
      out.push({ order_item_id: c.order_item_id.trim(), quantity });
    } else if (typeof c.sku === "string" && c.sku.trim() && quantity > 0) {
      out.push({ sku: c.sku.trim(), quantity });
    }
  }
  return out;
}

/**
 * An empty field is not a change: `edit_order_delivery` coalesces blanks to
 * the stored value, so sending one would claim an edit that never happened.
 */
export function normaliseDeliveryFields(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  const fields = raw as Record<string, unknown>;
  for (const key of DELIVERY_FIELDS) {
    const value = fields[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim();
  }
  return out;
}
