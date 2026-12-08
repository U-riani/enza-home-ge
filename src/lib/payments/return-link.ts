import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The link the bank sends the customer back on.
 *
 * 🔴 WHY IT IS SIGNED. The return page has to show whether the payment
 * actually went through, which means reading the order. `/?order=ENZ-10042`
 * alone would let anyone walk the sequence — the order numbers come from a
 * counter — and read other people's totals and telephone numbers. And trusting
 * the bank's own `?r=success` would let a customer type it themselves and be
 * told their unpaid order is paid.
 *
 * So the order number is signed when the payment is started, and the page only
 * reads an order whose token verifies. The customer gets the truth; nobody
 * gets a list.
 *
 * Keyed on `BOG_SECRET_KEY` on purpose: these links exist only where the
 * gateway does, so one credential covers both and there is no second variable
 * to forget. Rotating the bank key invalidates outstanding links, which is the
 * correct direction to fail.
 */

/** The key is a parameter so the rules below can be tested without a deployment. */
export function signingKey(
  env: { BOG_SECRET_KEY?: string } = process.env as { BOG_SECRET_KEY?: string },
): string {
  return (env.BOG_SECRET_KEY ?? "").trim();
}

export function returnToken(orderNumber: string, key = signingKey()): string | null {
  if (!key) return null;
  return createHmac("sha256", key).update(`order:${orderNumber}`).digest("base64url").slice(0, 32);
}

export function returnTokenValid(
  orderNumber: string, token: string | null | undefined, key = signingKey(),
): boolean {
  const want = returnToken(orderNumber, key);
  if (!want || !token) return false;
  const a = Buffer.from(want);
  const b = Buffer.from(token);
  // length-independent, so a wrong token leaks nothing through timing
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
