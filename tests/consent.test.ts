import {
  CONSENT_MISSING, CONSENT_TEXT, CONSENT_VERSION, consentBlock, consentError,
  consentMetadata,
} from "@/lib/consent";

/**
 * The consent a new customer must give (owner's request, 2026-11-14).
 *
 * Small, and the two claims worth holding:
 *
 *   · the registration is blocked while the box is unticked — in the form AND
 *     in the database, which is where it matters, because the sign-up call
 *     goes from the browser straight to Supabase Auth and a disabled button
 *     stops nobody who posts the request themselves;
 *   · the stored record names the WORDING, not just a boolean. A sentence that
 *     changes later must not silently claim that everybody who agreed to the
 *     old one agreed to the new one.
 *
 * The database half is proved against a real insert that rolls back, in
 * `supabase/checks/0035_apply_and_verify.py`.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- the gate ---------------------------------------------------------
check("an unticked box blocks the registration", consentBlock(false), CONSENT_MISSING);
check("a ticked box lets it through", consentBlock(true), null);

// ---- what is sent and stored -----------------------------------------
check("the consent travels as a string Postgres can compare",
  consentMetadata(true),
  { notifications_consent: "true", notifications_consent_text: CONSENT_VERSION });
check("refusing is recorded as a refusal, not as an absent field",
  consentMetadata(false).notifications_consent, "false");
check("the wording version travels with the answer",
  consentMetadata(false).notifications_consent_text, CONSENT_VERSION);

// ---- the wording itself ----------------------------------------------
check("the text actually asks about notifications",
  /შეტყობინებ/.test(CONSENT_TEXT), true);
check("…and says who sends them", /ენზა ჰოუმ/.test(CONSENT_TEXT), true);
check("…and by which channel", /ელფოსტ/.test(CONSENT_TEXT) && /SMS/.test(CONSENT_TEXT), true);
check("the version id is set and looks like a version", /^notify-v\d+$/.test(CONSENT_VERSION), true);

// ---- the database's refusal, translated -------------------------------
check("the database's refusal becomes the same sentence the form shows",
  consentError("NOTIFICATIONS_CONSENT_REQUIRED"), CONSENT_MISSING);
check("…even wrapped in Postgres's own words",
  consentError('error: NOTIFICATIONS_CONSENT_REQUIRED (code P0001)'), CONSENT_MISSING);
check("an unrelated error is left alone for the caller to show",
  consentError("User already registered"), null);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
