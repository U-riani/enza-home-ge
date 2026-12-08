/**
 * Who has to verify a phone number before an order is accepted (§5.2).
 *
 * The specification asks for verification at checkout. The site promised it
 * too — the registration form said „ნომრის დადასტურებას მოგთხოვთ — ეს საჭიროა
 * შეკვეთის გასაფორმებლად" — and then accepted orders from unverified numbers,
 * which a real order placed on 2026-10-22 proved. One of the two had to change.
 *
 * It could not simply be switched on either: where no gateway is configured
 * **nobody can verify at all**, and a gate would then refuse every order on
 * the site. So the rule is written out properly and asks whether verification
 * is even possible — `smsConfigured` is `sms-config`'s verdict, and the day
 * the owner adds a key this gate starts applying by itself:
 *
 *   · no SMS provider  → no gate. The promise is not made either (the copy
 *     reads the same flag), so nothing is claimed that cannot be done;
 *   · a guest          → no gate. `request_phone_code` works off `auth.uid()`,
 *     so someone without an account has no way to verify, and §13's own note
 *     says a shop that refuses unregistered orders is a shop with fewer
 *     orders;
 *   · a signed-in customer whose number is verified → through, and §5.2 says
 *     it is not asked again;
 *   · a signed-in customer whose number is not      → refused, with a reason.
 *
 * The caller passes `phoneVerifiedAt` only when the verified number is the one
 * being ordered with — §5.3: changing the number resets the status.
 */

export type PhoneGateInput = {
  /** is there a provider that could send a code at all? */
  smsConfigured: boolean;
  /** a guest cannot verify, because the OTP functions need `auth.uid()` */
  signedIn: boolean;
  /** already matched against the number in use, or null */
  phoneVerifiedAt: string | null;
};

export type PhoneGate =
  | { allowed: true }
  | { allowed: false; reason: "UNVERIFIED_PHONE"; message: string };

export const UNVERIFIED_PHONE_MESSAGE =
  "შეკვეთის გასაფორმებლად დაადასტურეთ ტელეფონის ნომერი — ანგარიშის გვერდზე " +
  "გამოგიგზავნით კოდს. თუ ნომერი შეცვალეთ, დადასტურება თავიდან სჭირდება.";

export function phoneGate(input: PhoneGateInput): PhoneGate {
  if (!input.smsConfigured) return { allowed: true };
  if (!input.signedIn) return { allowed: true };
  if (input.phoneVerifiedAt) return { allowed: true };
  return {
    allowed: false,
    reason: "UNVERIFIED_PHONE",
    message: UNVERIFIED_PHONE_MESSAGE,
  };
}
