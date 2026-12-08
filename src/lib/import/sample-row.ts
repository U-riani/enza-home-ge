/**
 * The identifier every downloadable sample row carries, and the one function
 * that recognises it.
 *
 * 🔴 ITS OWN MODULE, WITH NO IMPORTS, AND THAT IS STRUCTURAL. The five import
 * parsers have to refuse this row, and `templates.ts` — which builds the
 * sample files — has to import all five parsers to read their column aliases.
 * Putting the sentinel in `templates.ts` would have closed that into a cycle,
 * and a cycle there is not harmless: `templates.ts` asserts every header
 * against its parser's alias table AT MODULE LOAD, so a half-initialised
 * import would throw while the module graph was still being built.
 *
 * WHY IT EXISTS AT ALL. The Product Master import creates a product for an
 * identifier it does not recognise — hidden, but created — so a sample row
 * left in the sheet by a colleague in a hurry would invent a product in the
 * catalogue; in the price import it would be a price nobody could explain.
 * „Unlikely to match the catalogue" is not good enough for a row we put in
 * the file ourselves, so every parser skips it by name.
 */

/**
 * What the sample row's identifier cell says.
 *
 * A word rather than a plausible article number: the owner's identifiers are
 * digits or latin ERP codes, so this cannot collide with one, and a colleague
 * reading the sheet can see what the row is for.
 */
export const SAMPLE_ID = "ნიმუში";

/** Accepted spellings, so a translated or re-typed template is still refused. */
const SAMPLE_WORDS = new Set([
  "ნიმუში", "ნიმუში-sku", "sample", "sample-sku", "example",
]);

/**
 * True when this cell is a sample row's identifier.
 *
 * Strict on purpose — the whole cell, trimmed and case-folded, nothing fuzzy.
 * A product genuinely named „ნიმუში" would be refused by name, which someone
 * can see and argue with; a loose match would drop real rows silently.
 */
export function isSampleIdentifier(value: unknown): boolean {
  return SAMPLE_WORDS.has(String(value ?? "").trim().toLowerCase());
}
