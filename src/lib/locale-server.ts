import { lang } from "next/root-params";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/locale";
import { uiTranslator } from "@/lib/catalogue-terms";

/**
 * Which language the page being rendered is in — asked of Next itself.
 *
 * `next/root-params` (16.3.0) hands any Server Component the dynamic segments
 * that sit ABOVE the root layout, which here is exactly `[lang]`. That is why
 * the language segment is the root layout rather than a folder inside one:
 * without it, the current language would have to be passed as a prop through
 * 28 server components and the 310 Georgian sentences in `src/lib`, and every
 * one of those hand-offs would be a place to forget it.
 *
 * `undefined` is a real answer, not a failure: `/admin` is its own root layout
 * with no `[lang]` above it (the owner's panel is Georgian only, by request),
 * and anything rendered there gets Georgian.
 */
export async function currentLocale(): Promise<Locale> {
  try {
    const value = await lang();
    return isLocale(value) ? value : DEFAULT_LOCALE;
  } catch {
    /**
     * 🔴 A ROUTE HANDLER, AND THAT IS NOT AN ERROR HERE — it is Next's own
     * restriction, stated in its documentation and enforced at build time:
     *
     *   „Route /sitemap.xml used `import('next/root-params').lang()` inside a
     *    Route Handler. Support for this API in Route Handlers is planned for
     *    a future version of Next.js."
     *
     * Four routes read the catalogue through a handler — `/sitemap.xml`,
     * `/api/search`, `/api/products` and `/api/checkout` — and without this
     * catch the first one FAILS THE BUILD (it did) while the other three
     * would have thrown on every request in production, taking the search
     * suggestions, the product feed and the checkout's own price check down
     * with them. Found by building; worth remembering as the reason this is a
     * try/catch and not an oversight.
     *
     * Georgian is the right answer for all four today: the sitemap reads
     * slugs and never a label, the checkout reads prices, and the search API
     * answers the suggestion panel, which will need the language passed in
     * its query string once the catalogue HAS English (phase 4) — a handler
     * cannot ask for it.
     */
    return DEFAULT_LOCALE;
  }
}

/** The translator for the page being rendered. */
export async function serverT(): Promise<(georgian: string) => string> {
  return uiTranslator(await currentLocale());
}
