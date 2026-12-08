import type { Metadata, Viewport } from "next";
import { serverT } from "@/lib/locale-server";
import { notFound } from "next/navigation";
import "../globals.css";
import { BODY_FONT, FONT_VARIABLES } from "@/lib/fonts";
import { SITE_URL } from "@/lib/site-url";
import { share } from "@/lib/share";
import { indexingAllowed } from "@/lib/indexing";
import { HTML_LANG, isLocale, LOCALES, translator, type Locale } from "@/lib/locale";
import { currentLocale } from "@/lib/locale-server";
import { LocaleProvider } from "@/lib/LocaleProvider";
import { SiteShell } from "@/components/layout/SiteShell";
import { setActiveLocale } from "@/lib/availability";

/**
 * The storefront's document — one per language (owner's request, 2026-11-19).
 *
 * 🔴 THIS IS A ROOT LAYOUT, and `[lang]` sits above it on purpose. Next hands
 * any Server Component the dynamic segments that appear BEFORE the root
 * layout (`next/root-params`, 16.3.0), so the whole shop can ask „which
 * language is this" without the answer being passed down through every
 * component and helper. It also lets `<html lang>` be the truth rather than a
 * literal: before this, every page of the site — including the ones about to
 * be served in English — said `lang="ka"`.
 *
 * `app/layout.tsx` is therefore GONE. Next allows one root layout per section
 * when there is no top-level layout, and this app has two: the shop here, and
 * the owner's panel at `app/admin/layout.tsx`, which is Georgian only. A URL
 * that matches no route at all belongs to neither, which is what
 * `app/global-not-found.tsx` is for.
 *
 * What belongs here is what every page of the shop needs whatever it is: the
 * document, its language, the fonts, the stylesheet and the metadata each
 * page then narrows for itself.
 */

/**
 * Both languages are built.
 *
 * 🔴 AND `dynamicParams` IS LEFT ALONE, which cost one deploy to learn. The
 * first version of this file declared `dynamicParams = false` so that
 * `/de/products` would be refused by the router before any layout ran. It
 * worked — and it also silently turned OFF on-demand rendering for the whole
 * tree beneath it, nested segments that ask for it by name included. Measured
 * on production: `/ka/products/unknown-category` came back as the bare global
 * 404 even though `products/[[...slug]]` declares `dynamicParams = true`
 * itself, for the documented reason that a category the owner creates in the
 * panel must be reachable without a deploy. A product added by tomorrow's
 * Excel import would have answered 404 until the next deploy.
 *
 * So the language is validated here instead, as the first thing this layout
 * does — before the shell, and therefore before the shop's five catalogue and
 * pricing reads.
 */
export function generateStaticParams(): { lang: Locale }[] {
  return LOCALES.map((lang) => ({ lang }));
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2487c1",
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const t = translator(locale);
  /**
   * 🔴 THE TITLE IS TRANSLATED TOO, not only the description. Measured on
   * production: `/en` served `<title>ენზა ჰოუმი | ავეჯი, მატრასი და სახლის
   * ტექსტილი</title>` — the one line of an English page that a search result,
   * a browser tab and a shared link all show was still Georgian, because only
   * the description below had been passed through the dictionary.
   */
  const title = t("ენზა ჰოუმი | ავეჯი, მატრასი და სახლის ტექსტილი");
  const description = t(
    "ენზა ჰოუმი — დივნები, საძინებელი, სასადილო ოთახი, ახალგაზრდული ოთახი, მატრასები, ხალიჩები, განათება და აქსესუარები. ხელმისაწვდომი დიზაინი საქართველოში.",
  );
  return {
    // the host this deployment is actually served from, unless
    // NEXT_PUBLIC_SITE_URL names the real domain. A canonical pointing at a
    // host with no DNS is worse than no canonical at all.
    metadataBase: new URL(SITE_URL),
    title: {
      default: title,
      template: `%s | ${t("ენზა ჰოუმი")}`,
    },
    description,
    // the home page's own card, and the default every page inherits when it
    // does not declare one. Without the picture a shared link drew a blank box.
    openGraph: share({ title, description, path: "/" }, locale),
    // the same switch `robots.ts` reads. robots.txt stops a crawl; it does NOT
    // stop a URL found elsewhere from being indexed without one, so while the
    // site is closed every page says so for itself as well.
    robots: indexingAllowed()
      ? { index: true, follow: true }
      : { index: false, follow: false },
  };
}

export default async function SiteLayout({
  children, params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  // the first statement in the file for a reason: anything that is not one of
  // the shop's two languages is not a page of the shop, and must not reach
  // SiteShell's reads
  const { lang: requested } = await params;
  if (!isLocale(requested)) notFound();
  const locale = await currentLocale();
  /**
   * 🔴 THE LANGUAGE IS INSTALLED HERE, NOT IN THE SHELL, AND THAT IS A BUG FIX.
   *
   * The availability engine composes its own sentences („In stock — 3 pcs")
   * and is told the language through a module variable. `SiteShell` set it —
   * and `SiteShell` is a SIBLING of the page, not its parent: Next renders
   * `children` in parallel with it, so a listing composed its labels before
   * the install had run. MEASURED on production: one English listing page
   * carried „In stock" ten times and „ადგილზე არ არის" seven times, in the
   * same HTML. This layout's body is the only thing that resolves before both
   * of them render.
   */
  setActiveLocale(locale);
  return (
    <html lang={HTML_LANG[locale]} className={FONT_VARIABLES}>
      <body style={{ fontFamily: BODY_FONT }}>
        {/* the language travels to the parts of the shop that run in the
            browser; everything on the server asks `next/root-params` */}
        <LocaleProvider locale={locale}>
          <SiteShell>{children}</SiteShell>
        </LocaleProvider>
      </body>
    </html>
  );
}
