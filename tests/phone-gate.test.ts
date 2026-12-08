import { phoneGate, UNVERIFIED_PHONE_MESSAGE } from "@/lib/phone-gate";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const gate = (over: Partial<Parameters<typeof phoneGate>[0]> = {}) =>
  phoneGate({ smsConfigured: true, signedIn: true, phoneVerifiedAt: null, ...over });

/**
 * §5.2 asks for a verified number at checkout, and the registration form
 * promised one — while the checkout accepted unverified numbers. A real order
 * placed in production on 2026-10-22 carried `phone_verified_at: null`.
 *
 * The rule could not simply be switched on: with no SMS provider nobody can
 * verify, so a gate today would refuse every order on the site.
 */
check("with no SMS provider there is no gate — nobody could pass it",
  gate({ smsConfigured: false }).allowed, true);
check("…not even for a signed-in customer with an unverified number",
  gate({ smsConfigured: false, signedIn: true, phoneVerifiedAt: null }).allowed, true);

// a guest has no account, and `request_phone_code` works off auth.uid()
check("a guest is never gated, because a guest cannot verify",
  gate({ signedIn: false }).allowed, true);

check("a signed-in customer with a verified number goes through",
  gate({ phoneVerifiedAt: "2026-10-22T00:00:00Z" }).allowed, true);
check("…and is not asked again (§5.2)",
  gate({ phoneVerifiedAt: "2020-01-01T00:00:00Z" }).allowed, true);

const refused = gate();
check("a signed-in customer with an unverified number is refused", refused.allowed, false);
check("…with a reason the caller can act on",
  refused.allowed === false && refused.reason, "UNVERIFIED_PHONE");
check("…and wording that says where to fix it",
  refused.allowed === false && refused.message === UNVERIFIED_PHONE_MESSAGE, true);
check("…which mentions that changing the number resets it (§5.3)",
  UNVERIFIED_PHONE_MESSAGE.includes("შეცვალეთ"), true);

// THE RULE THAT KEEPS THE SHOP OPEN: the gate is off until it can be passed
check("every combination without SMS is allowed",
  [true, false].flatMap((signedIn) =>
    [null, "2026-01-01"].map((v) =>
      gate({ smsConfigured: false, signedIn, phoneVerifiedAt: v }).allowed)),
  [true, true, true, true]);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
