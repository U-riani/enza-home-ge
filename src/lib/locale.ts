import EN from "@/data/i18n/en.json";

/**
 * The two languages the shop is served in, and the rules for moving between
 * them (owner's request, 2026-11-19: „GEO / ENG on the public site only").
 *
 * 🔴 THE LANGUAGE IS IN THE PATH, and that is the whole design. Every page
 * lives under `/ka/...` or `/en/...`, so each language has its own address,
 * its own prerendered HTML and its own entry in the sitemap. The alternative
 * — one address per page with the language in a cookie — was measured and
 * rejected: reading a cookie makes a route dynamic, which would take all
 * 3,204 product pages off static prerendering and ISR, and search engines
 * would only ever see one of the two languages.
 *
 * Pure and client-safe: the switch in the header, every link on the site and
 * the metadata of every page read these same rules. Anything that needs the
 * CURRENT language on the server reads it from `lib/locale-server.ts`, which
 * asks Next for the `[lang]` segment itself.
 */

export const LOCALES = ["ka", "en"] as const;
export type Locale = (typeof LOCALES)[number];

/** Georgian. The shop is Georgian first and English second. */
export const DEFAULT_LOCALE: Locale = "ka";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** What `<html lang>` says. */
export const HTML_LANG: Record<Locale, string> = { ka: "ka", en: "en" };

/** What a shared link says it is (`og:locale`). */
export const OG_LOCALE: Record<Locale, string> = { ka: "ka_GE", en: "en_US" };

/** What the switch in the header shows. */
export const LOCALE_LABEL: Record<Locale, string> = { ka: "ქარ", en: "ENG" };

/** The name of each language IN that language, for the switch's title. */
export const LOCALE_NAME: Record<Locale, string> = { ka: "ქართული", en: "English" };

/**
 * The dictionaries.
 *
 * 🔴 THE KEY IS THE GEORGIAN SENTENCE ITSELF. There are 1,023 distinct
 * Georgian strings written into 114 files, and inventing a key for each one
 * would mean 1,023 chances to mistype a name nobody can read back. Keyed by
 * the Georgian, a missing translation falls back to the Georgian — the shop
 * stays whole while it is being translated, and an untranslated sentence is
 * visible rather than blank. The cost is that changing a Georgian sentence
 * orphans its translation, which `tests/i18n.test.ts` is there to catch.
 *
 * Georgian has no dictionary because Georgian is what the code says.
 */
const DICTIONARIES: Record<Locale, Record<string, string>> = {
  ka: {},
  en: EN as Record<string, string>,
};

/** How many sentences each language has — reported by the tests. */
export function dictionarySize(locale: Locale): number {
  return Object.keys(DICTIONARIES[locale]).length;
}

/**
 * The translator for one language: Georgian in, that language out.
 *
 * Never throws and never returns empty — an unknown sentence comes back as
 * it went in.
 */
export function translator(locale: Locale): (georgian: string) => string {
  const dictionary = DICTIONARIES[locale];
  return (georgian: string) => dictionary[georgian] ?? georgian;
}

/** Paths that are not pages of the shop and must never be prefixed. */
function isSitePath(path: string): boolean {
  if (!path.startsWith("/")) return false;        // #anchor, mailto:, https:, tel:
  if (path.startsWith("//")) return false;        // protocol-relative, i.e. elsewhere
  const head = path.split(/[/?#]/)[1] ?? "";
  // the API, the owner's panel, Next's own assets and the files at the root
  // (robots.txt, sitemap.xml, icon.png …) belong to no language
  if (["api", "admin", "_next", "auth"].includes(head)) return false;
  return !head.includes(".");
}

/** The first path segment, when it names a language. */
export function localeIn(pathname: string): Locale | null {
  const head = pathname.split("/")[1];
  return isLocale(head) ? head : null;
}

/** A path with its language stripped: `/en/products/soft` → `/products/soft`. */
export function stripLocale(pathname: string): string {
  const found = localeIn(pathname);
  if (!found) return pathname || "/";
  const rest = pathname.slice(found.length + 1);
  return rest.startsWith("/") ? rest : `/${rest}` === "/" ? "/" : `/${rest}`;
}

/**
 * The address of `path` in one language.
 *
 * Idempotent: a path that already carries a language gets that language
 * replaced, not a second prefix. This is what makes it safe to wrap every
 * link on the site in one component.
 */
export function withLocale(locale: Locale, path: string): string {
  if (!isSitePath(path)) return path;
  const bare = stripLocale(path);
  return bare === "/" ? `/${locale}` : `/${locale}${bare}`;
}

/**
 * The one rule for „English if there is any, Georgian otherwise".
 *
 * 🔴 A BLANK ENGLISH VALUE MUST NOT WIN. `name_en ?? name_ka` reads naturally
 * and is wrong: an empty string is not null, so a product whose English name
 * is `""` would render with no name at all. Migration 0036 forbids that state
 * in the database with a check constraint; this forbids it in the reader as
 * well, because the admin override layer is free-form JSON that no constraint
 * covers. Two guards, one rule, written once.
 *
 * Georgian is returned as-is without looking at the English at all — the shop
 * is Georgian first, and `/ka` must not be able to change because somebody
 * typed in the English field.
 */
export function localised(locale: Locale, georgian: string, english: string | null | undefined): string;
export function localised(locale: Locale, georgian: string | null | undefined, english: string | null | undefined): string | null;
export function localised(
  locale: Locale, georgian: string | null | undefined, english: string | null | undefined,
) {
  if (locale !== DEFAULT_LOCALE) {
    const value = (english ?? "").trim();
    if (value) return value;
  }
  return georgian ?? null;
}

/** The same rule for a list: an English list counts only if it has content. */
export function localisedList(
  locale: Locale, georgian: string[], english: string[] | null | undefined,
): string[] {
  if (locale !== DEFAULT_LOCALE) {
    const value = (english ?? []).filter((line) => typeof line === "string" && line.trim());
    if (value.length > 0) return value;
  }
  return georgian;
}
