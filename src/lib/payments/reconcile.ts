import "server-only";
import { getBogPaymentDetails } from "@/lib/payments/bog";
import { settlementFor } from "@/lib/payments/bog-callback";
import { pendingGatewayReference, settleGatewayPayment } from "@/lib/payments/store";

/**
 * Asks the bank directly what happened to an order's payment.
 *
 * 🔴 THE FAILURE THIS REPAIRS. The callback is the bank talking to our server,
 * and it can be lost — a cold start, a deploy mid-payment, or, most likely
 * during sandbox testing, a callback URL the bank cannot reach. The customer
 * has paid; the shop has them down as unpaid. BoG's documentation says to
 * resolve exactly this by fetching the payment's details, so the return page
 * does that whenever it finds an unsettled payment.
 *
 * It is safe to call repeatedly: the settlement function is idempotent, and
 * once a payment is settled there is no reference left to look up, so this
 * stops doing anything at all.
 */
export async function reconcileBogPayment(
  orderNumber: string,
): Promise<"settled" | "unchanged" | "nothing-pending"> {
  const ref = await pendingGatewayReference(orderNumber, "BOG");
  if (!ref.ok || !ref.value) return "nothing-pending";

  const details = await getBogPaymentDetails(ref.value);
  if (!details.ok) return "unchanged";

  const outcome = settlementFor(details.statusKey);
  // „processing" is still in flight, and a partial or refunded amount is for a
  // person to look at — neither is this function's business
  if (outcome !== "paid" && outcome !== "failed") return "unchanged";

  const settled = await settleGatewayPayment(
    "BOG",
    details.orderId,
    outcome === "paid",
    outcome === "paid" ? details.transferAmount : null,
    details.transactionId,
  );
  if (!settled.ok) {
    console.error("[bog] reconcile could not settle", orderNumber, settled.error);
    return "unchanged";
  }
  return settled.value.changed ? "settled" : "unchanged";
}
