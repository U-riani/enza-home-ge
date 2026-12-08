import type { Metadata } from "next";
import { DEFAULT_LOCALE, LOCALES, OG_LOCALE, withLocale, type Locale } from "@/lib/locale";
import { uiTranslator } from "@/lib/catalogue-terms";

/**
 * What a shared link looks like (Open Graph).
 *
 * MEASURED BEFORE WRITING: on a launch rehearsal with indexing switched on,
 * the home page, every category page and every editorial page carried
 * `og:title` and `og:description` and **no picture at all** — a link posted
 * to Facebook or sent on WhatsApp showed a blank card. Product pages had a
 * picture but had lost `og:site_name`, `og:locale` and `og:type`, because a
 * page's `openGraph` REPLACES the one in the root layout rather than merging
 * with it. And no page anywhere emitted `og:url`.
 *
 * That matters more here than in most shops: this catalogue will be shared in
 * Georgian Facebook and Messenger far more often than it will be crawled.
 *
 * So every page builds its card through this one function, which cannot
 * forget a field.
 */

export const SITE_NAME = "ენზა ჰოუმ საქართველო";

/**
 * The picture a page falls back to.
 *
 * A wide editorial photograph the site already publishes — not a logo, which
 * reads as an empty box at the size Facebook draws a card. Deliberately a
 * constant rather than the owner's replaceable slot: metadata is produced
 * outside the render that installs those overrides, so reading them here
 * would be a different picture on a different request.
 */
export const SHARE_IMAGE =
  "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/07/09/3baf0ab8-5664-418f-a769-83003c8ddc38.jpg";

/**
 * The same suffix the page title carries.
 *
 * The root layout applies `"%s | ენზა ჰოუმი"` to `title`, but a page that
 * declares its own `openGraph` steps outside that template — so a shared card
 * would read „ჩვენ შესახებ" with no shop name on it. Applied here instead of
 * in each page, and only when the title does not already carry it.
 *
 * 🔴 AND IT FOLLOWS THE LANGUAGE. MEASURED on production after the English
 * shop went live: `/en/products/soft` shared as „Soft furniture — მოდელები და
 * ფასები | ენზა ჰოუმი" — an English title with a Georgian shop name welded to
 * it, on the one line that Facebook, Messenger and Google show. The suffix and
 * the site name are both dictionary entries, so they are looked up rather than
 * written twice.
 */
export const TITLE_SUFFIX = "ენზა ჰოუმი";

/** The shop's name in `locale` — „ენზა ჰოუმ საქართველო" / „Enza Home Georgia". */
export function siteName(locale: Locale = DEFAULT_LOCALE): string {
  return uiTranslator(locale)(SITE_NAME);
}

/**
 * A product's full name for a title: „name — subtitle", or just the name.
 *
 * 🔴 FOUND ON THE LIVE SITE, 2026-11-19. The product page interpolated the
 * subtitle straight into the title — ``${name} — ${subtitle}`` — with nothing
 * guarding the empty case, so every product without one got a dangling
 * separator and a double space:
 *
 *     „მატრასი 060x120 —  | ენზა ჰოუმი"
 *
 * That is 2,604 of the 3,204 visible products — 81% of the shop — and it shows
 * in the browser tab, in search results and on every shared link. It surfaced
 * only because a test import put a new name on one product and the title was
 * read back from production; three other places in the same file already
 * called `.trim()`, so the omission looked like the exception it was.
 *
 * A function rather than a conditional at the call site, so the rule is
 * testable and there is one of it.
 */
export function productTitle(name: string, subtitle: string | null | undefined): string {
  const tail = (subtitle ?? "").trim();
  return tail ? `${name.trim()} — ${tail}` : name.trim();
}

export function withSuffix(title: string, locale: Locale = DEFAULT_LOCALE): string {
  const suffix = uiTranslator(locale)(TITLE_SUFFIX);
  const clean = title.trim();
  // either spelling of the shop's name counts as already carrying it, so a
  // title that came through the dictionary is not suffixed twice
  if (clean.includes(suffix) || clean.includes(TITLE_SUFFIX)) return clean;
  return `${clean} | ${suffix}`;
}

export type ShareInput = {
  title: string;
  description?: string;
  /** site-relative, starting with "/" — resolved against `metadataBase` */
  path: string;
  /** page's own pictures, most representative first */
  images?: string[];
  /**
   * Keep this page out of search entirely.
   *
   * For a page that exists for ONE visitor and one visit — the payment
   * return, which is reachable only with a signed token. Indexing it would
   * put „გადახდა მიღებულია" in search results, and a crawler following the
   * link would land on a refusal.
   */
  noIndex?: boolean;
};

/**
 * The complete card for one page.
 *
 * `twitter:*` is NOT built here: Next derives it from this object, and
 * duplicating it would be a second place to forget a field.
 */
export function share(input: ShareInput, locale: Locale = DEFAULT_LOCALE): Metadata["openGraph"] {
  const images = (input.images ?? []).filter((u) => typeof u === "string" && u.startsWith("http"));
  return {
    type: "website",
    siteName: siteName(locale),
    locale: OG_LOCALE[locale],
    title: withSuffix(input.title, locale),
    ...(input.description ? { description: input.description } : {}),
    url: withLocale(locale, absolute(input.path)),
    // never someone else's product photo as this page's picture: a page with
    // no picture of its own falls back to the shop's, which is always true
    images: images.length > 0 ? images.slice(0, 4) : [SHARE_IMAGE],
  };
}

/** Site-relative, with the leading slash it is resolved against. */
function absolute(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

/**
 * A whole page's metadata, so one string is written once.
 *
 * The canonical comes from the same `path` the card does: before this, four
 * pages had a share card pointing one way and no canonical at all, which is
 * how two addresses for one page start competing in search.
 *
 * 🔴 `path` IS WRITTEN WITHOUT A LANGUAGE and gets one here (2026-11-19).
 * Every page of the shop now answers at `/ka/…` and `/en/…`, so a canonical
 * of „/about" would name an address that only redirects, and the two
 * languages would compete for one place in search instead of pointing at
 * each other. `alternates.languages` is what tells a crawler they are the
 * same page in two languages, and `x-default` names the Georgian one as the
 * shop's own.
 *
 * `locale` is an argument rather than something this function looks up,
 * because the lookup is only available inside a render — see
 * `lib/page-meta.ts`, which supplies it — and a rule with no argument cannot
 * be tested.
 */
export function pageMeta(input: ShareInput, locale: Locale = DEFAULT_LOCALE): Metadata {
  const path = absolute(input.path);
  return {
    title: input.title,
    ...(input.description ? { description: input.description } : {}),
    alternates: {
      canonical: withLocale(locale, path),
      languages: {
        ...Object.fromEntries(LOCALES.map((l) => [l, withLocale(l, path)])),
        "x-default": withLocale(DEFAULT_LOCALE, path),
      },
    },
    ...(input.noIndex ? { robots: { index: false, follow: false } } : {}),
    openGraph: share(input, locale),
  };
}
