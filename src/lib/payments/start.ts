import "server-only";
import { BOG_CONFIGURED, createBogOrder } from "@/lib/payments/bog";
import { startGatewayPayment } from "@/lib/payments/store";
import { returnToken } from "@/lib/payments/return-link";
import { SITE_URL } from "@/lib/site-url";

/**
 * Sends a placed order to Bank of Georgia and returns where to send the browser.
 *
 * ORDER OF OPERATIONS, and it matters: the order exists in our database FIRST,
 * and only then is a payment opened for it. A gateway-first flow would mean a
 * customer who pays and then hits a failed insert has given money for nothing
 * we can find. This way the worst case is an order that is recorded but unpaid
 * — which is this shop's normal state anyway, since it has always taken cash
 * on delivery.
 */

export type PaymentStart =
  | { ok: true; redirectUrl: string }
  | { ok: false; error: string; detail?: string };

export async function startBogPayment(order: {
  id: string;
  number: string;
  total: number;
  lines: number;
  buyer?: { name?: string; phone?: string };
}): Promise<PaymentStart> {
  if (!BOG_CONFIGURED) return { ok: false, error: "BOG_NOT_CONFIGURED" };

  /**
   * 🔴 BoG REQUIRES AN HTTPS `callback_url` and refuses anything else. On a
   * development machine `SITE_URL` is `http://localhost`, so the failure would
   * arrive as an opaque rejection from the bank. Saying it here means a
   * developer reads the reason instead of guessing at a 400.
   */
  if (!SITE_URL.startsWith("https://")) {
    return { ok: false, error: "CALLBACK_NOT_HTTPS", detail: SITE_URL };
  }

  const token = returnToken(order.number);
  if (!token) return { ok: false, error: "BOG_NOT_CONFIGURED" };

  const done = (outcome: "success" | "fail") =>
    `${SITE_URL}/checkout/done?order=${encodeURIComponent(order.number)}` +
    `&t=${encodeURIComponent(token)}&r=${outcome}`;

  const created = await createBogOrder({
    externalOrderId: order.number,
    total: order.total,
    /**
     * ONE basket line, not one per product — deliberately.
     *
     * BoG's `total_amount` is what the customer is charged, and this order's
     * total includes delivery and any discount. Sending per-product lines
     * would mean a sum that has to agree with that total to the tetri, and a
     * rounding difference on three lines would either be rejected by the bank
     * or, worse, charge a different number than the shop computed. The
     * itemisation already lives in our own order and in the e-mail the sales
     * team receives; the bank only needs the amount and a reference.
     */
    basket: [{
      product_id: order.number,
      quantity: 1,
      unit_price: order.total,
      description: order.lines === 1 ? "Enza Home — 1 ნივთი" : `Enza Home — ${order.lines} ნივთი`,
    }],
    callbackUrl: `${SITE_URL}/api/payments/bog/callback`,
    successUrl: done("success"),
    failUrl: done("fail"),
    buyer: order.buyer?.name
      ? { full_name: order.buyer.name, ...(order.buyer.phone ? { masked_phone: order.buyer.phone } : {}) }
      : undefined,
  });

  if (!created.ok) return created;

  /**
   * The PENDING row is written BEFORE the customer leaves. The callback finds
   * the order by this row's reference, so without it a successful payment
   * would arrive about an order nothing could identify — and the function it
   * calls refuses rather than guesses (`PAYMENT_NOT_FOUND`).
   */
  const pending = await startGatewayPayment(order.id, "BOG", created.orderId, order.total);
  if (!pending.ok) return { ok: false, error: pending.error };

  return { ok: true, redirectUrl: created.redirectUrl };
}
