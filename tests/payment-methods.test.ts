import { onlinePaymentReady, paymentMethods, CASH_ONLY } from "@/lib/payment-methods";
import {
  availabilityFrom, bogCredentialsPresent, paymentMisconfigured,
} from "@/lib/payments/availability";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * 🔴 THE DEFECT THIS REPLACES: the footer showed VISA · Mastercard · BOG ·
 * TBC · Amex under „გადახდის მეთოდები" while the checkout takes nothing but
 * cash on delivery. Five card brands, none of them possible.
 */
check("with no gateway the shop offers exactly one thing, and says which",
  paymentMethods(CASH_ONLY), [{ id: "cash", label: "ნაღდი ანგარიშსწორება მიწოდებისას" }]);
check("…and no card brand is named anywhere in it",
  /visa|master|amex/i.test(JSON.stringify(paymentMethods(CASH_ONLY))), false);
check("…so nothing promises an online payment", onlinePaymentReady(CASH_ONLY), false);
check("the default argument is the safe one, not the permissive one",
  paymentMethods().map((m) => m.id), ["cash"]);

check("a live gateway puts the card first, where a customer looks",
  paymentMethods({ online: "bog" }).map((m) => m.id), ["card", "cash"]);
check("…named for the bank that actually takes it",
  paymentMethods({ online: "bog" })[0].label, "ბარათით — BOG");
check("…and then the promise may be made", onlinePaymentReady({ online: "bog" }), true);

/**
 * 🔴 BOTH HALVES OR NEITHER. A switch with no account behind it would put a
 * card button in the checkout that reaches a bank refusal — the same selling
 * fiction, rebuilt by one setting.
 */
const KEYS = { BOG_PUBLIC_KEY: "k", BOG_SECRET_KEY: "s" };
const NONE = {};

check("credentials alone do not turn card payment on (today's state)",
  availabilityFrom(false, KEYS), { online: null });
check("…and that is not a misconfiguration, it is sandbox testing",
  paymentMisconfigured(false, KEYS), false);
check("the switch alone does not either", availabilityFrom(true, NONE), { online: null });
check("…and THAT is a misconfiguration worth blocking a launch over",
  paymentMisconfigured(true, NONE), true);
check("both together, and only then", availabilityFrom(true, KEYS), { online: "bog" });

check("blank credentials are no credentials",
  availabilityFrom(true, { BOG_PUBLIC_KEY: " ", BOG_SECRET_KEY: "s" }), { online: null });
check("…and half a pair is none either",
  bogCredentialsPresent({ BOG_PUBLIC_KEY: "k" }), false);
check("a complete pair is recognised on its own, for the readiness screen",
  bogCredentialsPresent(KEYS), true);

/**
 * 🔴 THE SWITCH USED TO BE `PAYMENT_PROVIDER`, AND IT COULD NOT WORK: the
 * storefront is prerendered, so the root layout read the environment at BUILD
 * time — measured, with the variable set the built footer still said cash
 * only. Nothing here reads the environment for the switch any more, and this
 * asserts it: an env-shaped argument has no effect at all.
 */
check("an environment variable cannot turn card payment on",
  availabilityFrom(false, { ...KEYS, PAYMENT_PROVIDER: "bog" } as typeof KEYS),
  { online: null });

/** TBC has a database column and no gateway; naming it would advertise nothing. */
check("the switch means BOG, the only gateway that exists",
  availabilityFrom(true, KEYS).online, "bog");

console.log(`payment-methods: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
