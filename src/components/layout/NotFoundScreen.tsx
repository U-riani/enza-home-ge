"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/ui/Logo";
import {
  DEFAULT_LOCALE,
  HTML_LANG,
  localeIn,
  withLocale,
  type Locale,
} from "@/lib/locale";
import { uiTranslator } from "@/lib/catalogue-terms";

/**
 * The 404 screen, shared by the shop's own `notFound()` boundary
 * (`app/[lang]/not-found.tsx`) and by the answer to an address that matches no
 * route at all (`app/global-not-found.tsx`).
 *
 * 🔴 IT RUNS IN THE BROWSER BECAUSE THAT IS THE ONLY PLACE THE LANGUAGE EXISTS.
 * Neither of its two callers can ask `next/root-params`: the shop's boundary is
 * rendered inside Next's own error document, where `lang()` throws, and the
 * global page answers the routing layer before any segment has been matched.
 * MEASURED on production after the English shop went live: `/en/checkout` (a
 * 404 — checkout exists only as `/checkout/done`) came back entirely in
 * Georgian, with every one of its sentences present in the dictionary.
 *
 * So the language is read from `location.pathname` AFTER MOUNT, not in a lazy
 * initial state. The global 404 is prerendered — in Georgian, since there is
 * no address at build time — so resolving the language during the first render
 * would make the client's markup disagree with the server's and hand React a
 * hydration mismatch on every English 404. One paint in Georgian and a
 * re-render is the honest cost. `<html lang>` is corrected in the same breath,
 * because on the global page it was prerendered as `ka` for every address.
 *
 * The links are plain `<a>` with the language composed here: `LocaleProvider`
 * is one of the things the missing layout would have provided, so `LocaleLink`
 * would quietly send an English visitor to the Georgian shop.
 */
export function NotFoundScreen() {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const t = uiTranslator(locale);
  const home = withLocale(locale, "/");

  useEffect(() => {
    const found = localeIn(window.location.pathname) ?? DEFAULT_LOCALE;
    setLocale(found);
    const tag = HTML_LANG[found];
    if (document.documentElement.lang !== tag) document.documentElement.lang = tag;
    /**
     * 🔴 THE BROWSER TAB IS NOT REACHABLE FROM HERE, AND IT WAS TRIED.
     * Setting `document.title` in this effect was deployed and MEASURED on
     * production: the body and `<html lang>` turned English, the tab kept
     * saying „გვერდი ვერ მოიძებნა | ენზა ჰოუმი", on a fresh URL with the
     * cache bypassed. Next re-applies the route's own resolved metadata after
     * hydration, so it wins whatever this effect writes, and the only ways
     * round it are a timer or a MutationObserver fighting the framework.
     * Left as it is: a 404 is `noindex`, so the Georgian title costs one
     * browser tab and nothing in search.
     */
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line">
        <div className="eh-container flex items-center justify-center py-5">
          {/* a raw <a>, deliberately: see the note above — locale-links-ok */}
          <a href={home} aria-label={`${t("ენზა ჰოუმ საქართველო")} — ${t("მთავარი")}`}>
            <Logo className="h-[22px] w-auto" />
          </a>
        </div>
      </header>

      <section className="eh-container flex flex-1 flex-col items-center justify-center py-20 text-center">
        {/* readable-text-ok: a 64px watermark, not the message — the heading
            below says what happened, and darkening this would turn a backdrop
            into a second headline */}
        <p className="eh-display text-[64px] leading-none text-black/15">404</p>
        <h1 className="eh-display mt-4 text-[24px] leading-8 lg:text-[30px]">
          {t("გვერდი ვერ მოიძებნა")}
        </h1>
        <p className="mt-3 max-w-[420px] text-[14px] font-light text-black/60">
          {t("შესაძლოა მისამართი შეიცვალა ან გვერდი წაიშალა. დაბრუნდით მთავარზე ან დაათვალიერეთ კოლექციები.")}
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {/* locale-links-ok: no provider here, so the language is composed above */}
          <a href={home} className="eh-btn eh-btn--filled">{t("მთავარი")}</a>
          <a href={withLocale(locale, "/products/soft")} className="eh-btn eh-btn--outlined">
            {t("კოლექციები")}
          </a>
        </div>
      </section>
    </div>
  );
}
