"use client";

import { createContext, useContext, useMemo } from "react";
import { DEFAULT_LOCALE, type Locale } from "@/lib/locale";
import { uiTranslator } from "@/lib/catalogue-terms";

/**
 * The page's language, for the parts of the shop that run in the browser.
 *
 * 🔴 WHY THIS EXISTS BESIDE `locale-server.ts`. `next/root-params` answers
 * „which language is this" for Server Components and cannot be imported into
 * a Client Component at all — the build refuses it. 32 of the shop's files
 * are client components (the basket, the checkout, the listing, sign-in), and
 * together they hold 362 Georgian lines. They read the language from here.
 *
 * One value travels — the language itself, four characters. The dictionary is
 * imported by this module rather than passed down, so it is a cached script
 * chunk instead of 40KB repeated in every page's payload.
 *
 * The default is Georgian, so anything rendered outside the storefront — the
 * owner's panel, the global 404 — reads correctly with no provider at all.
 */
const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({
  locale, children,
}: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** The translator for the page: Georgian in, the page's language out. */
export function useT(): (georgian: string) => string {
  const locale = useLocale();
  return useMemo(() => uiTranslator(locale), [locale]);
}
