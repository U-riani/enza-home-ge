import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_LOCALE, dictionarySize, isLocale, localeIn, localised, localisedList,
  LOCALES, stripLocale, translator, withLocale,
} from "@/lib/locale";
import { pageMeta, share } from "@/lib/share";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/** The shop is Georgian first; English is the second address, never the default. */
check("two languages, Georgian first", [LOCALES, DEFAULT_LOCALE], [["ka", "en"], "ka"]);
check("anything else is not a language",
  ["ka", "en", "ru", "KA", "", "x"].map(isLocale), [true, true, false, false, false, false]);

/* ------------------------------------------------------ addresses */
check("the front door of each language", LOCALES.map((l) => withLocale(l, "/")), ["/ka", "/en"]);
check("a page keeps its path and gains a language",
  withLocale("en", "/products/soft"), "/en/products/soft");
/** Idempotent, which is what makes it safe to wrap every link in one component. */
check("a language already in the address is REPLACED, never doubled",
  [withLocale("ka", "/en/p/x"), withLocale("en", "/en/p/x")], ["/ka/p/x", "/en/p/x"]);
check("a query string survives", withLocale("en", "/search?q=divani"), "/en/search?q=divani");

/**
 * 🔴 What must NEVER be prefixed. Each of these would break something
 * different: the API would 404, the owner's panel would bounce through a
 * redirect, Supabase's own callback address would stop matching the one
 * registered with it, and `/robots.txt` would stop being at the root where a
 * crawler looks for it.
 */
check("nothing that is not a page of the shop is touched",
  ["/api/search?q=a", "/admin/products", "/auth/callback", "/robots.txt",
   "/sitemap.xml", "/icon.png", "#main", "mailto:a@b.ge", "tel:+995",
   "https://enzahome.ge/x", "//evil.example"].map((p) => withLocale("en", p)),
  ["/api/search?q=a", "/admin/products", "/auth/callback", "/robots.txt",
   "/sitemap.xml", "/icon.png", "#main", "mailto:a@b.ge", "tel:+995",
   "https://enzahome.ge/x", "//evil.example"]);

check("the language can be read back out of an address",
  ["/en/cart", "/ka", "/cart", "/"].map(localeIn), ["en", "ka", null, null]);
check("…and stripped off it",
  ["/en/products/soft", "/ka", "/cart", "/"].map(stripLocale),
  ["/products/soft", "/", "/cart", "/"]);

/* ------------------------------------------------------ the dictionary */
check("Georgian needs no dictionary", dictionarySize("ka"), 0);
const t = translator("en");
check("a translated sentence comes back in English", t("კალათა"), "Cart");
check("an untranslated one comes back in Georgian, not empty",
  t("ეს წინადადება ლექსიკონში არ არის"), "ეს წინადადება ლექსიკონში არ არის");
check("Georgian's translator is the identity",
  translator("ka")("კალათა"), "კალათა");

/**
 * 🔴 THE KEY IS THE GEORGIAN SENTENCE, so a sentence edited in the code
 * silently orphans its translation and the English page quietly turns
 * Georgian. Nothing else would notice, so this does: every key must still be
 * somewhere in `src/`.
 */
const SRC = "src";
const text: string[] = [];
(function walk(dir: string) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (/\.(ts|tsx|json)$/.test(entry.name) && !p.includes("i18n")) {
      text.push(fs.readFileSync(p, "utf8"));
    }
  }
})(SRC);
/**
 * Whitespace is collapsed on both sides before comparing: JSX wraps a long
 * sentence across lines with indentation in the middle, so the source holds
 * „…დაათვალიერეთ\n        კოლექციები." for a key that is one line. Comparing
 * raw text reported that sentence as orphaned while it was on the screen.
 */
const flat = (value: string) => value.replace(/\s+/g, " ");
const haystack = flat(text.join("\n"));
const dictionary = JSON.parse(
  fs.readFileSync("src/data/i18n/en.json", "utf8"),
) as Record<string, string>;
/**
 * A few keys are not in the code at all, and that is correct: they are
 * sentences the DATABASE holds — a product's feature line, a campaign's
 * wording — which the storefront prints through the same dictionary. They are
 * listed here by hand so that „not in src" keeps meaning „orphaned" for
 * everything else.
 */
const FROM_THE_DATABASE = [
  "ანტისტატიკური, ანტიალერგიული, ადვილად იწმინდება",
  "დარეგისტრირდით ენზა ჰოუმ საქართველოზე და მიიღეთ ფასდაკლება პირველივე ონლაინ შენაძენზე.",
];
const orphans = Object.keys(dictionary)
  .filter((k) => !k.startsWith("_"))
  .filter((k) => !FROM_THE_DATABASE.includes(k))
  .filter((k) => !haystack.includes(flat(k)));
check("no English translation is keyed to a sentence the code no longer says",
  orphans, []);
check("the dictionary is not empty and is all strings",
  [dictionarySize("en") > 50, Object.values(dictionary).every((v) => typeof v === "string")],
  [true, true]);

/* --------------------------------------- the catalogue's two languages (0036) */
check("English is shown when there is English",
  localised("en", "მატრასი", "Mattress"), "Mattress");
check("Georgian is shown when there is not",
  [localised("en", "მატრასი", null), localised("en", "მატრასი", undefined)],
  ["მატრასი", "მატრასი"]);
/**
 * 🔴 The assertion this rule exists for. `name_en ?? name_ka` reads naturally
 * and would render a product with no name at all the moment somebody saved an
 * empty English field. Migration 0036 forbids it in the database; this forbids
 * it in the reader, because the admin override layer is free-form JSON that no
 * constraint covers.
 */
check("a blank English value never shadows the Georgian",
  ["", "   ", "\n"].map((blank) => localised("en", "მატრასი", blank)),
  ["მატრასი", "მატრასი", "მატრასი"]);
check("the Georgian page cannot be changed by the English field",
  localised("ka", "მატრასი", "Mattress"), "მატრასი");
check("a missing value stays missing rather than becoming empty text",
  localised("en", null, null), null);
/** Even an English value cannot fill a Georgian blank on the Georgian page. */
check("…and the Georgian page shows nothing rather than the English",
  localised("ka", null, "Mattress"), null);

check("a list follows the same rule",
  [localisedList("en", ["ა"], ["a", "b"]), localisedList("en", ["ა"], []),
   localisedList("en", ["ა"], null), localisedList("ka", ["ა"], ["a"])],
  [["a", "b"], ["ა"], ["ა"], ["ა"]]);
check("…and blank lines in an English list do not count as content",
  localisedList("en", ["ა", "ბ"], ["", "  "]), ["ა", "ბ"]);

/* ------------------------------------------------------ what a crawler reads */
const META = pageMeta({ title: "ჩვენ შესახებ", description: "ენზა", path: "/about" }, "en");
check("the canonical names the page's own language",
  META.alternates?.canonical, "/en/about");
/** A pair that points only one way is read as a guess, not a statement. */
check("…and both languages are declared, with Georgian as the default",
  META.alternates?.languages,
  { ka: "/ka/about", en: "/en/about", "x-default": "/ka/about" });
check("the card says which language it is in",
  [share({ title: "a", path: "/about" }, "en")?.locale,
   share({ title: "a", path: "/about" })?.locale],
  ["en_US", "ka_GE"]);
check("the card's url carries the language too",
  share({ title: "a", path: "/about" }, "en")?.url, "/en/about");

console.log(`i18n: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
