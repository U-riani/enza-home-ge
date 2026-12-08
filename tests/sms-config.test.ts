import { smsAction, smsConfig, smsReady } from "@/lib/sms-config";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * 🔴 THE DEFECT THIS REPLACES. Production had `GOSMS_API_KEY` + `SENDER_NAME`
 * set. The code read `SMS_API_KEY` + `SMS_SENDER`. So phone verification was
 * off, the readiness screen said „not configured", and `phoneGate` waved every
 * order through — with a paid gateway sitting right there, unused.
 */
check("the names production actually has resolve to a working gateway",
  smsConfig({ GOSMS_API_KEY: "k", SENDER_NAME: "ENZA HOME" }),
  { ok: true, provider: "gosms", apiKey: "k", sender: "ENZA HOME" });
check("…and the variable name alone picks the provider, with no second setting",
  smsReady({ GOSMS_API_KEY: "k", SENDER_NAME: "E" }), true);

check("the generic names still work, and still mean smsoffice",
  smsConfig({ SMS_API_KEY: "k", SMS_SENDER: "E" }),
  { ok: true, provider: "smsoffice", apiKey: "k", sender: "E" });
check("an explicit SMS_PROVIDER overrides the guess",
  smsConfig({ SMS_PROVIDER: "GoSMS", GOSMS_API_KEY: "k", SENDER_NAME: "E" }).ok &&
    (smsConfig({ SMS_PROVIDER: "GoSMS", GOSMS_API_KEY: "k", SENDER_NAME: "E" }) as { provider: string }).provider,
  "gosms");
check("…and a generic key with SMS_PROVIDER=gosms goes to gosms",
  (smsConfig({ SMS_PROVIDER: "gosms", SMS_API_KEY: "k", SMS_SENDER: "E" }) as { provider?: string }).provider,
  "gosms");

check("a key with no sender is not „configured“ — gosms refuses an unapproved sender",
  smsConfig({ GOSMS_API_KEY: "k" }), { ok: false, provider: "gosms", missing: "sender" });
check("…and the screen names the variable to set",
  smsAction({ GOSMS_API_KEY: "k" }), "Vercel → SENDER_NAME (gosms.ge-ში დადასტურებული) ან SMS_SENDER");
check("a sender with no key likewise",
  smsConfig({ SENDER_NAME: "E" }).ok, false);
check("nothing set at all is simply not configured", smsReady({}), false);
check("…and blank strings are nothing, not a gateway",
  smsReady({ GOSMS_API_KEY: "   ", SENDER_NAME: "  " }), false);

/**
 * A provider nobody wrote a branch for must not look configured: `sendVerificationSms`
 * would reach a `switch` with no case and the customer would be told „sent".
 */
check("a gateway this code cannot speak to is refused by name",
  smsConfig({ SMS_PROVIDER: "twilio", SMS_API_KEY: "k", SMS_SENDER: "E" }),
  { ok: false, provider: "twilio", missing: "provider" });
check("…and says so", smsAction({ SMS_PROVIDER: "twilio", SMS_API_KEY: "k", SMS_SENDER: "E" })?.includes("twilio"), true);

check("a configured gateway asks for nothing",
  smsAction({ GOSMS_API_KEY: "k", SENDER_NAME: "E" }), undefined);

console.log(`sms-config: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
