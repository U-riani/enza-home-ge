/**
 * What a new customer is asked to agree to (owner's request, 2026-11-14).
 *
 * The wording and its IDENTIFIER live together, and the identifier is stored
 * on the customer beside the timestamp (`customers.notifications_consent_text`,
 * migration 0035). That is the whole reason this file exists rather than a
 * sentence typed into the form: the day the wording changes, every account
 * still says which version it agreed to, and „who consented to this text" has
 * an answer instead of a guess.
 *
 * 🔴 CHANGE THE ID WHENEVER THE TEXT CHANGES. Editing the sentence and leaving
 * the id alone would silently claim that people who agreed to the old wording
 * agreed to the new one.
 */

export const CONSENT_VERSION = "notify-v1";

export const CONSENT_TEXT =
  "ვეთანხმები, რომ ენზა ჰოუმი შეკვეთის სტატუსისა და სპეციალური "
  + "შეთავაზებების შესახებ შეტყობინებებს გამომიგზავნის ელფოსტით ან SMS-ით.";

/**
 * The reason a registration cannot be submitted, or null.
 *
 * Pure and exported so the form and its test ask the same question. The box
 * is NOT pre-ticked: the owner asked for the customer's agreement, and a box
 * that arrives already ticked records a click nobody made.
 */
export const CONSENT_MISSING = "რეგისტრაციის დასასრულებლად თანხმობა საჭიროა.";

export function consentBlock(agreed: boolean): string | null {
  return agreed ? null : CONSENT_MISSING;
}

/** What travels to Supabase Auth with the sign-up, and therefore to 0035. */
export function consentMetadata(agreed: boolean) {
  return {
    notifications_consent: agreed ? "true" : "false",
    notifications_consent_text: CONSENT_VERSION,
  };
}

/**
 * The database's refusal, in the customer's language.
 *
 * `handle_new_user` raises `NOTIFICATIONS_CONSENT_REQUIRED` when a
 * registration arrives without consent — which only happens if something
 * bypassed the form. Mapped here so that case still reads as an instruction
 * rather than as a Postgres error.
 */
export function consentError(message: string): string | null {
  return message.includes("NOTIFICATIONS_CONSENT_REQUIRED") ? CONSENT_MISSING : null;
}
