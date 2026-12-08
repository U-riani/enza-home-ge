import { NotFoundScreen } from "@/components/layout/NotFoundScreen";

/**
 * The storefront's 404 — a dead product link, a category that no longer
 * exists, a blog post that was removed. Every `notFound()` inside
 * `app/[lang]` arrives here, and it arrives in the language the visitor was
 * reading: `next/root-params` answers this file even though no layout of ours
 * renders it.
 *
 * 🔴 AND THAT IS WHY IT CARRIES ITS OWN HEADER AND ITS OWN LINKS. It used to
 * render inside the shop's layout, with the real header, category bar and
 * footer around it. Since the language became a top-level dynamic segment it
 * does not. MEASURED on a production build, twice, with
 * `experimental.globalNotFound` on and off — it makes no difference here:
 *
 *   · the status is 404, which is the part search engines act on;
 *   · the document is `<html id="__next_error__">`, Next's own error
 *     document, so none of our layout renders — no header, no footer, no
 *     `<html lang>`, no `LocaleProvider`;
 *   · this component's markup arrives in the React payload rather than in the
 *     served HTML, so the body is filled in by the browser. A visitor sees
 *     the page; a reader with no JavaScript sees an empty one.
 *
 * Next's own docs name the cause in the `global-not-found` note: a root
 * layout defined with top-level dynamic segments „makes composing a
 * consistent 404 page harder". The only way back to a server-rendered 404
 * with the shop's chrome is to stop the language being a root segment, which
 * is what buys `<html lang>` and `next/root-params` for all 6,623 pages. That
 * trade was made deliberately; this note is here so the next person does not
 * have to measure it again.
 *
 * 🔴 AND THAT IS ALSO WHY THE LANGUAGE COMES FROM THE URL, not from
 * `next/root-params`. The note above used to claim root params answer this
 * file; they do not. MEASURED on production after the English shop went live:
 * `/en/checkout` (a 404 — checkout exists only as `/checkout/done`) came back
 * with „გვერდი ვერ მოიძებნა" and „კოლექციები" in Georgian, with every one of
 * those sentences present in the dictionary. `lang()` throws inside this
 * boundary, `currentLocale()` catches it and falls back to Georgian, and an
 * English visitor was told in Georgian that their page was missing.
 *
 * Since this component's markup is produced in the BROWSER (the point above),
 * `location.pathname` is the one source of the language that is actually
 * there — read once, in a lazy initial state, so the first paint is already
 * in the right language rather than flashing Georgian. On a server render it
 * resolves to Georgian, which is exactly what it did before.
 *
 * So the chrome is not assumed: the screen carries its own header and its own
 * plain `<a>` links, and it is shared with `app/global-not-found.tsx` —
 * `NotFoundScreen` has the rest of the reasoning.
 *
 * It reads no data, and that is a rule: Next ships a segment's not-found
 * boundary with every page under that segment, so whatever is in this file is
 * paid for by all 6,623 pages of the shop.
 */
export default function SiteNotFound() {
  return <NotFoundScreen />;
}
