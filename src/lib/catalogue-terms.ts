import TERMS from "@/data/i18n/catalogue-terms.json";
import { DEFAULT_LOCALE, translator, type Locale } from "@/lib/locale";

/**
 * The middle step between „there is English in the database" and „show the
 * Georgian" (owner's request, 2026-11-20).
 *
 * 🔴 WHY A DICTIONARY WORKS HERE AND WOULD NOT WORK ON PROSE. The catalogue's
 * names are not written, they are COMPOSED: „NOAH ბალიშის პირი 50x70 ინდიგო",
 * „ორადგილიანი თეთრეულის ნაკრები". Measured on the live catalogue — all 1,661
 * Georgian product names, every subtitle and every colour word are built from
 * **300 distinct Georgian words**, and Georgian and English put the adjective
 * on the same side of the noun. So a term list turns almost the whole
 * catalogue into English mechanically, today, with no content project.
 *
 * 🔴 AND THE ONE RULE THAT MAKES IT HONEST: if a single Georgian letter
 * survives the substitution, this returns NULL and the reader falls back to
 * the Georgian. „NOAH pillowcase 50x70 ინდიგო" is worse than either language
 * — it reads as a bug, and it teaches a visitor that the English pages are
 * broken. All or nothing, per field.
 *
 * Order of resolution, which is what the owner asked for:
 *
 *   1. `name_en` — a person typed it. Always wins.
 *   2. this — the terms the catalogue is written in.
 *   3. `name_ka` — the truth, in the wrong language, which is still better
 *      than a blank or a half-translated line.
 */

/**
 * The phrases, longest first and anchored to word boundaries.
 *
 * 🔴 BOTH HALVES OF THAT ARE A BUG FIX. Longest-first alone turned
 * „დეკორატიული ბალიშის პირი" into „decorative cushionს პირი", because
 * „დეკორატიული ბალიში" is a prefix of „…ბალიშის" — the phrase matched inside
 * a longer word. Measured: 8 products and one subtitle fell back to Georgian
 * for exactly this reason before the boundary was added. The lookaround lets
 * a phrase match only when a Georgian letter does not continue on either
 * side, which is what „word" means in a script with no capitals.
 */
const PHRASES: [RegExp, string][] = Object.entries(TERMS.phrases as Record<string, string>)
  .sort((a, b) => b[0].length - a[0].length)
  .map(([georgian, english]) => [
    new RegExp(`(?<![\\u10A0-\\u10FF])${georgian}(?![\\u10A0-\\u10FF])`, "g"),
    english,
  ]);

const WORDS = TERMS.words as Record<string, string>;

const GEORGIAN = /[Ⴀ-ჿ]/;
const GEORGIAN_RUN = /[Ⴀ-ჿ]+/g;

/** How many terms the dictionary holds — reported by the tests. */
export const TERM_COUNT = PHRASES.length + Object.keys(WORDS).length;

function tidy(text: string): string {
  let out = text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:)])/g, "$1")
    .replace(/\(\s+/g, "(")
    .trim();
  /**
   * „სიგ.×სიმ." is a Georgian abbreviation with its full stops; „W.×H." is
   * not how English writes it, and the dots look like a typo in the middle of
   * a product subtitle.
   */
  out = out.replace(/\b([WHD])\.(?=\s*[×x)])/g, "$1");
  // Georgian has no capital letters, so a translated line starts lower-case.
  // A line that begins with a brand („NOAH …") is already right.
  return out.replace(/^[a-z]/, (c) => c.toUpperCase());
}

/**
 * Georgian catalogue text in English, or null when it cannot be done fully.
 *
 * Text that carries no Georgian at all — a brand name like „FIT & FLEX" — is
 * returned as it is: it is already the same in both languages.
 */
export function translateCatalogueText(text: string | null | undefined): string | null {
  const source = (text ?? "").trim();
  if (!source) return null;
  if (!GEORGIAN.test(source)) return source;

  let out = source;
  for (const [pattern, english] of PHRASES) out = out.replace(pattern, english);
  out = out.replace(GEORGIAN_RUN, (word) => WORDS[word] ?? word);
  if (GEORGIAN.test(out)) return null;
  return tidy(out);
}

/** The same, for a list: translated only if EVERY line could be. */
export function translateCatalogueList(lines: string[] | null | undefined): string[] | null {
  const source = (lines ?? []).filter((line) => typeof line === "string" && line.trim());
  if (source.length === 0) return null;
  const out: string[] = [];
  for (const line of source) {
    const english = translateCatalogueText(line);
    if (!english) return null;
    out.push(english);
  }
  return out;
}

/**
 * The owner's three steps, in one place: `_en` → terms → Georgian.
 *
 * MEASURED on the live catalogue the day it was written: the term list
 * translates 1,661 of 1,661 product names, 445 of 445 subtitles, 153 of 153
 * colour words, 63 of 63 category labels, 73 of 73 specification names, 328
 * of 328 specification values, 134 of 153 feature lines and 559 of 899
 * descriptions. What it cannot finish falls back to Georgian whole.
 */
export function localisedCatalogue(
  locale: Locale, georgian: string, english: string | null | undefined,
): string;
export function localisedCatalogue(
  locale: Locale, georgian: string | null | undefined, english: string | null | undefined,
): string | null;
export function localisedCatalogue(
  locale: Locale, georgian: string | null | undefined, english: string | null | undefined,
) {
  if (locale === DEFAULT_LOCALE) return georgian ?? null;
  const typed = (english ?? "").trim();
  if (typed) return typed;
  const machine = translateCatalogueText(georgian);
  if (machine) return machine;
  return georgian ?? null;
}

/** The same three steps for a list of lines. */
export function localisedCatalogueList(
  locale: Locale, georgian: string[], english: string[] | null | undefined,
): string[] {
  if (locale === DEFAULT_LOCALE) return georgian;
  const typed = (english ?? []).filter((line) => typeof line === "string" && line.trim());
  if (typed.length > 0) return typed;
  return translateCatalogueList(georgian) ?? georgian;
}

/**
 * The translator the INTERFACE uses: its own dictionary first, then the
 * catalogue's terms (owner's request, 2026-11-20).
 *
 * 🔴 WHY THE TWO ARE CHAINED. Half of what the footer, the mega menu and the
 * campaign blocks say is furniture vocabulary the catalogue dictionary
 * already knows — „ხალიჩები", „საწერი მაგიდა", „თეთრეულის კომპლექტი",
 * „განათება". Keying those a second time in `en.json` would be the same
 * translation written twice, and the day one of them changed the two copies
 * would disagree. So the UI dictionary answers first — it is where a sentence
 * gets its own wording — and anything it does not know is tried as catalogue
 * text, which is all-or-nothing and falls back to Georgian.
 */
export function uiTranslator(locale: Locale): (georgian: string) => string {
  const ui = translator(locale);
  if (locale === DEFAULT_LOCALE) return ui;
  return (georgian: string) => {
    const said = ui(georgian);
    if (said !== georgian) return said;
    return translateCatalogueText(georgian) ?? georgian;
  };
}
