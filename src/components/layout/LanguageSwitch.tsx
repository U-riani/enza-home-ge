"use client";

import { usePathname } from "next/navigation";
import { LOCALES, LOCALE_LABEL, LOCALE_NAME, withLocale } from "@/lib/locale";
import { useLocale } from "@/lib/LocaleProvider";

/**
 * GEO / ENG (owner's request, 2026-11-19).
 *
 * Each language is a real address, so the switch is a LINK to this same page
 * in the other language — which means it can be opened in a new tab, copied,
 * sent to somebody, and read by a crawler as the `hreflang` pair it already
 * declares.
 *
 * 🔴 A PLAIN `<a>`, NOT `next/link`, and not `LocaleLink`:
 *
 *   · `LocaleLink` would be wrong by definition — it keeps a link in the
 *     language being read, and this is the one control whose job is to leave
 *     it;
 *   · a full page load is what makes this correct rather than nearly correct.
 *     `<html lang>`, the metadata, the share card and the dictionary all
 *     change together, and nothing of the old language survives in client
 *     state. Switching language is something a visitor does once, not
 *     something they do while browsing.
 *
 * The query string is deliberately dropped: reading it would mean
 * `useSearchParams`, which opts a component out of static prerendering, and
 * this control is in the header of all 6,400 prerendered pages. A visitor
 * switching language mid-search lands on the same page without their term,
 * which is a smaller price than the whole header rendering in the browser.
 */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const current = useLocale();
  const pathname = usePathname();

  return (
    <div className={`flex items-center gap-1 ${className}`} role="group" aria-label="Language">
      {LOCALES.map((locale, i) => {
        const on = locale === current;
        return (
          <span key={locale} className="flex items-center">
            {/* The separator between „ქარ" and „ENG" carries no information: it
                is `aria-hidden`, and darkening it would make the divider
                compete with the two words it stands between. readable-text-ok */}
            {i > 0 && <span aria-hidden className="px-1 text-black/35">/</span>}
            {on ? (
              <span
                aria-current="true"
                className="text-[12px] font-semibold leading-4 text-enza-blue-deep"
              >
                {LOCALE_LABEL[locale]}
              </span>
            ) : (
              <a
                href={withLocale(locale, pathname)}
                hrefLang={locale}
                title={LOCALE_NAME[locale]}
                className="text-[12px] font-light leading-4 text-black/60 transition-colors hover:text-enza-blue-deep"
              >
                {LOCALE_LABEL[locale]}
              </a>
            )}
          </span>
        );
      })}
    </div>
  );
}
