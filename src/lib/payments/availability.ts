import type { PaymentAvailability } from "@/lib/payment-methods";

/**
 * Is there a card gateway — the switch and the account, together.
 *
 * Two things have to be true at once, and keeping them together is the point:
 *
 *   · `payment.card_enabled` — the owner has turned card payment on, from
 *     /admin/promotions, with no deploy;
 *   · `BOG_PUBLIC_KEY` + `BOG_SECRET_KEY` — there is an account behind it.
 *
 * 🔴 EITHER ONE ALONE IS A TRAP. Credentials with the switch off is the safe,
 * quiet state this deployment is in today — the keys exist and nothing offers
 * a card. The other way round is the dangerous one: a switch with no account
 * behind it would put a „ბარათით" button in the checkout that reaches a bank
 * refusal, which is precisely the selling fiction the footer was cleaned of.
 * So neither half can work on its own.
 *
 * 🔴 AND WHY THE SWITCH IS NOT AN ENVIRONMENT VARIABLE. It was one
 * (`PAYMENT_PROVIDER`) and it could not work: the storefront is prerendered,
 * so the root layout reads env at BUILD time. Measured — with the variable
 * set, the built site still said cash only. A setting in the database is read
 * per request, and saving it already revalidates the layout.
 *
 * TBC is deliberately absent. The database accepts a 'TBC' payment (§40) and
 * the sales team can record one by hand, but no TBC gateway is implemented, so
 * naming it here would advertise a redirect that does not exist.
 */

export type PaymentEnv = {
  BOG_PUBLIC_KEY?: string;
  BOG_SECRET_KEY?: string;
};

/** Credentials present — ready for sandbox testing, not necessarily selling. */
export function bogCredentialsPresent(env: PaymentEnv = process.env as PaymentEnv): boolean {
  return Boolean((env.BOG_PUBLIC_KEY ?? "").trim() && (env.BOG_SECRET_KEY ?? "").trim());
}

export function availabilityFrom(
  enabled: boolean, env: PaymentEnv = process.env as PaymentEnv,
): PaymentAvailability {
  return { online: enabled && bogCredentialsPresent(env) ? "bog" : null };
}

/**
 * The state worth shouting about on the readiness screen: the owner thinks
 * card payment is on, and it cannot be.
 */
export function paymentMisconfigured(
  enabled: boolean, env: PaymentEnv = process.env as PaymentEnv,
): boolean {
  return enabled && !bogCredentialsPresent(env);
}
