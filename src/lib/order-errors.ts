/**
 * What the database can refuse an order for, and what it cannot.
 *
 * Split out of `orders-server.ts` so the DISTINCTION can be tested: a refusal
 * this site expects is a sentence for the customer and nothing else, while
 * anything unrecognised is a failure the owner has to hear about. Today an
 * unexpected one produced „სცადეთ თავიდან" on the screen and absolutely
 * nothing anywhere else — `console.error` goes to Vercel's live log stream,
 * which cannot be read after the fact.
 */

/** Refusals the shop makes on purpose, each with its own wording. */
export const ORDER_REFUSALS: Record<string, string> = {
  EMPTY_CART: "კალათა ცარიელია.",
  TOO_MANY_ITEMS: "კალათაში ძალიან ბევრი პოზიციაა.",
  ITEM_NOT_ORDERABLE:
    "კალათაში არის პროდუქტი, რომლის შეკვეთაც ამჟამად შეუძლებელია — " +
    "შესაძლოა ფასი ჯერ არ არის დადასტურებული. განაახლეთ გვერდი.",
};

/**
 * `INSUFFICIENT_STOCK` is deliberately absent from the list above: it is
 * parsed into figures and named against the product (§20, §21), not mapped to
 * a sentence. It is still an EXPECTED outcome, so it must not raise an alarm —
 * losing the last unit between the basket and the transaction is ordinary.
 */
const EXPECTED_WITHOUT_WORDING = ["INSUFFICIENT_STOCK"];

export function refusalFor(message: string): string | null {
  const key = Object.keys(ORDER_REFUSALS).find((k) => message.includes(k));
  return key ? ORDER_REFUSALS[key] : null;
}

/**
 * True when the database said no for a reason this site planned for.
 *
 * Everything else — a broken function, a permission change, a column that
 * moved, the database being unreachable — is a failure, and the difference
 * decides whether the owner is told.
 */
export function isExpectedOrderError(message: string): boolean {
  if (!message) return false;
  return (
    refusalFor(message) !== null ||
    EXPECTED_WITHOUT_WORDING.some((code) => message.includes(code))
  );
}
