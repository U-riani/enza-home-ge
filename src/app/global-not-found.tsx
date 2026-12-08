import "./globals.css";
import { BODY_FONT, FONT_VARIABLES } from "@/lib/fonts";
import { DEFAULT_LOCALE, HTML_LANG } from "@/lib/locale";
import { NotFoundScreen } from "@/components/layout/NotFoundScreen";

/**
 * The answer to an address that matches no route in the app at all.
 *
 * 🔴 WHY THIS IS NOT `not-found.tsx` ANY MORE (2026-11-19). Since the language
 * moved into the path there is no single root layout to compose a global 404
 * from — the shop's document lives at `app/[lang]/layout.tsx` and the owner's
 * panel has its own — and Next's own documentation names exactly this case:
 * „Your root layout is defined using top-level dynamic segments, which makes
 * composing a consistent 404 page harder". `global-not-found.tsx` answers the
 * routing layer directly, before any rendering, which is why it has to carry
 * its own `<html>`, its own stylesheet and its own fonts.
 *
 * It is NOT the 404 a visitor normally meets. A dead product or a category
 * that no longer exists calls `notFound()` from inside the shop, and
 * `app/[lang]/not-found.tsx` answers those with the full header and footer in
 * the right language. What is left for this file is an address that matches
 * nothing — `/produkte`, a mistyped path, an old link with no language — and
 * it answers in Georgian, the shop's own language, with the way back.
 *
 * It reads no data, and that is a rule rather than a preference: this page is
 * the one Next renders when it has decided not to render the app.
 *
 * 🔴 THE SCREEN ITSELF IS SHARED WITH THE SHOP'S BOUNDARY and picks its
 * language up from `location.pathname` in the browser, because this file is
 * reached before any segment has been matched and so can never ask
 * `next/root-params`. Before that, a visitor reading the English shop who
 * mistyped an address was told in Georgian that the page was missing.
 * `<html lang>` below is the prerendered value and the screen corrects it.
 */
export const metadata = {
  title: "გვერდი ვერ მოიძებნა | ენზა ჰოუმი",
  robots: { index: false, follow: true },
};

export default function GlobalNotFound() {
  return (
    <html lang={HTML_LANG[DEFAULT_LOCALE]} className={FONT_VARIABLES}>
      <body style={{ fontFamily: BODY_FONT }}>
        <NotFoundScreen />
      </body>
    </html>
  );
}
