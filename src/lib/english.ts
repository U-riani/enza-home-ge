/**
 * The English fields a person may type into the panel, and the rules for them.
 *
 * 🔴 WHY ENGLISH IS NOT AN OVERRIDE. A Georgian correction goes into
 * `products.admin_overrides` for one reason: the Excel importer owns the base
 * column and would undo a hand edit on the next upload. Nothing writes the
 * `_en` columns — not the importer, not the ERP sync, not the price publish —
 * so English is written straight to the column, the same way `variant_group`
 * and `admin_image_url` are. One layer fewer, and no „base vs correction" to
 * explain for a field that has no base.
 *
 * Pure, so the rules can be tested without a database: see
 * `tests/english-admin.test.ts`.
 */
import type { OverridableField } from "@/lib/overrides";

export const ENGLISH_FIELDS = [
  "name_en",
  "subtitle_en",
  "description_en",
  "badge_en",
] as const;

export type EnglishField = (typeof ENGLISH_FIELDS)[number];

/**
 * Which Georgian column each one is the translation of.
 *
 * Typed as an overridable field rather than as a string: the panel shows the
 * Georgian the SHOP shows, which means a hand correction when there is one,
 * and that lookup is keyed by exactly these names.
 */
export const GEORGIAN_TWIN: Record<EnglishField, OverridableField> = {
  name_en: "name_ka",
  subtitle_en: "subtitle_ka",
  description_en: "description_ka",
  badge_en: "badge_ka",
};

/** What the panel calls each field. The panel is Georgian — owner's request. */
export const ENGLISH_LABEL: Record<EnglishField, string> = {
  name_en: "დასახელება",
  subtitle_en: "ქვესათაური",
  description_en: "აღწერა",
  badge_en: "ბეჯი",
};

/**
 * Lengths, matched to what the Georgian side already holds: the longest
 * Georgian description in the catalogue is under 1,200 characters and the
 * longest name under 90, so these are headroom rather than a limit anybody
 * will meet. A cap exists at all because a paste of a whole web page into the
 * description box should be refused here rather than by the database.
 */
export const ENGLISH_MAX: Record<EnglishField, number> = {
  name_en: 200,
  subtitle_en: 300,
  description_en: 4000,
  badge_en: 40,
};

/** The fields that are one line, where newlines are not content. */
const SINGLE_LINE: EnglishField[] = ["name_en", "subtitle_en", "badge_en"];

export function isEnglishField(value: unknown): value is EnglishField {
  return typeof value === "string" && (ENGLISH_FIELDS as readonly string[]).includes(value);
}

/**
 * What will actually be stored.
 *
 * 🔴 EMPTY MEANS „NO ENGLISH", AND THEREFORE NULL — never the empty string.
 * The storefront reads `localised(locale, ka, en)`, which falls back to the
 * Georgian when the English is missing; an empty string stored instead of
 * NULL would satisfy „there is English" in the database's eyes while
 * rendering as nothing. Migration 0036 has a check constraint that refuses
 * it, and this is the other half of the same rule: clearing the box is how a
 * translation is removed, so it has to arrive here as NULL rather than be
 * refused as invalid.
 */
export function cleanEnglish(field: EnglishField, raw: unknown): string | null {
  let value = typeof raw === "string" ? raw : "";
  value = value.replace(/\r\n/g, "\n").trim();
  if (SINGLE_LINE.includes(field)) value = value.replace(/\s+/g, " ").trim();
  else value = value.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  if (!value) return null;
  return value.slice(0, ENGLISH_MAX[field]);
}

/**
 * How much of one product is translated — what the panel shows as a state
 * rather than making a person compare four boxes.
 *
 * „Nothing to translate" is its own answer: 2,604 of 3,204 products have no
 * subtitle at all, and a field with no Georgian behind it is not missing an
 * English version.
 */
export function englishProgress(
  georgian: Partial<Record<EnglishField, string | null>>,
  english: Partial<Record<EnglishField, string | null>>,
): { translated: number; translatable: number } {
  let translated = 0;
  let translatable = 0;
  for (const field of ENGLISH_FIELDS) {
    const source = (georgian[field] ?? "").trim();
    if (!source) continue;
    translatable += 1;
    if ((english[field] ?? "").trim()) translated += 1;
  }
  return { translated, translatable };
}
