import { NextResponse } from "next/server";
import { bogCallbackPublicKey, getBogPaymentDetails } from "@/lib/payments/bog";
import { readCallbackClaim, settlementFor, verifyCallbackSignature } from "@/lib/payments/bog-callback";
import { settleGatewayPayment } from "@/lib/payments/store";
import { alertFailure } from "@/lib/alert";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Bank of Georgia tells us what happened (§40).
 *
 * This URL is public — the bank has no password of ours, and it cannot be put
 * behind the admin gate. So the design question is not "how do we authenticate
 * the caller" but "what is this request allowed to decide", and the answer is:
 * nothing.
 *
 * 🔴 THE CALLBACK BODY IS A NOTIFICATION, NOT EVIDENCE. BoG documents the
 * `Callback-Signature` header as OPTIONAL. That leaves no safe way to treat
 * the body as authoritative: refusing unsigned callbacks would drop real
 * payments, and accepting them would let anyone who knows a BoG order id mark
 * an order paid. So the only thing taken from the body is WHICH order to look
 * at, and the amount and the status are then read back from BoG over our own
 * authenticated connection (`getBogPaymentDetails`). A forged callback can
 * therefore achieve exactly one thing: make this server re-read the truth.
 *
 * The signature is still verified when present, and a mismatch is recorded —
 * it would mean either a forgery attempt or a BoG change worth knowing about.
 *
 * ALWAYS 200 ON A RECOGNISED ORDER. BoG retries until it is acknowledged, so a
 * 500 for a problem that will not fix itself buys nothing but noise.
 */
export async function POST(req: Request) {
  // the raw bytes, before any parsing — the signature covers exactly these
  const raw = await req.text();

  /**
   * The key is the ENVIRONMENT's key. Sandbox callbacks are signed with a
   * different private key than live ones, so a single hard-coded key makes
   * every genuine sandbox callback look forged — see `bog-callback.ts`.
   */
  const verdict = verifyCallbackSignature(
    raw,
    req.headers.get("Callback-Signature"),
    bogCallbackPublicKey(),
  );

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, error: "UNREADABLE" }, { status: 400 });
  }

  const claim = readCallbackClaim(parsed);
  if (!claim) {
    return NextResponse.json({ ok: false, error: "NO_ORDER_ID" }, { status: 400 });
  }

  if (verdict === "invalid") {
    /**
     * Not a refusal: the settlement below reads the truth from BoG regardless,
     * so a bad signature cannot cause a wrong payment. It is recorded because
     * the only two explanations — someone forging callbacks, or BoG changing
     * how it signs — both need a person to look.
     */
    console.error("[bog] callback signature did not verify", { order: claim.orderId });
    await alertFailure("BOG_CALLBACK_SIGNATURE", "Callback-Signature did not verify", {
      bogOrderId: claim.orderId,
      externalOrderId: claim.externalOrderId,
    }).catch(() => {});
  }

  const details = await getBogPaymentDetails(claim.orderId);
  if (!details.ok) {
    /**
     * We know an order id but not its state. Retrying is exactly right here,
     * so this is the one case that answers with a 5xx on purpose.
     */
    console.error("[bog] could not read payment details", details.error, details.detail ?? "");
    return NextResponse.json({ ok: false, error: details.error }, { status: 502 });
  }

  const outcome = settlementFor(details.statusKey);

  if (outcome === "pending") {
    // „created", „processing", „blocked": nothing has happened yet, and saying
    // so is not a failure — BoG sends a further callback when it has
    return NextResponse.json({ ok: true, status: details.statusKey, settled: false });
  }

  if (outcome === "review") {
    /**
     * A partial completion or a refund. The money moved, but not the order's
     * amount, and this shop has no automatic answer to that — a person has to
     * decide. Recorded loudly and deliberately NOT settled.
     */
    console.error("[bog] payment needs a person", { order: claim.orderId, status: details.statusKey });
    await alertFailure("BOG_PAYMENT_NEEDS_REVIEW", `BoG status ${details.statusKey}`, {
      bogOrderId: claim.orderId,
      externalOrderId: details.externalOrderId,
      transferAmount: details.transferAmount,
      requestAmount: details.requestAmount,
    }).catch(() => {});
    return NextResponse.json({ ok: true, status: details.statusKey, settled: false });
  }

  const paid = outcome === "paid";
  const settled = await settleGatewayPayment(
    "BOG",
    details.orderId,
    paid,
    // the amount the bank actually moved, never the one we asked for
    paid ? details.transferAmount : null,
    details.transactionId,
  );

  if (!settled.ok) {
    if (settled.error === "PAYMENT_NOT_FOUND") {
      /**
       * A BoG order this shop never started. Either a callback for a different
       * merchant's order reached us, or someone is probing. There is nothing
       * to retry, so it is acknowledged and dropped.
       */
      console.error("[bog] callback for an unknown payment", claim.orderId);
      return NextResponse.json({ ok: true, settled: false, error: "UNKNOWN_PAYMENT" });
    }
    console.error("[bog] settlement failed", settled.error);
    await alertFailure("BOG_SETTLEMENT_FAILED", settled.error, {
      bogOrderId: claim.orderId, externalOrderId: details.externalOrderId,
    }).catch(() => {});
    // a database problem WILL benefit from BoG trying again
    return NextResponse.json({ ok: false, error: settled.error }, { status: 503 });
  }

  if (settled.value.reason === "AMOUNT_MISMATCH") {
    console.error("[bog] amount mismatch", {
      order: claim.orderId, transfer: details.transferAmount,
    });
    await alertFailure("BOG_AMOUNT_MISMATCH",
      `BoG moved ${details.transferAmount} for order ${details.externalOrderId}`, {
        bogOrderId: claim.orderId, requestAmount: details.requestAmount,
      }).catch(() => {});
  }

  return NextResponse.json({
    ok: true,
    status: settled.value.status,
    settled: settled.value.changed,
  });
}

/**
 * A GET here is someone checking whether the endpoint exists, not a payment.
 * It answers without touching anything, so that a mistyped callback URL in the
 * bank's portal is visible as a 405 rather than as silence.
 */
export function GET() {
  return NextResponse.json({ ok: false, error: "POST_ONLY" }, { status: 405 });
}
