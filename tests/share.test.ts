import { pageMeta, productTitle, share, SHARE_IMAGE, SITE_NAME } from "@/lib/share";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const og = (i: Parameters<typeof share>[0]) => share(i) as Record<string, unknown>;

/**
 * The rehearsal that produced these: with indexing on, the home page, the
 * category pages and the editorial pages had no `og:image` at all, and no
 * page anywhere had `og:url`. A page's `openGraph` replaces the root one, so
 * product pages had also silently lost site_name, locale and type.
 */
const CARD = og({ title: "ბლოგი", description: "იდეები", path: "/blog" });
check("a page with no picture of its own still has one", CARD.images, [SHARE_IMAGE]);
/**
 * The language is part of the address since 2026-11-19, and the card carries
 * the default one when nobody says otherwise — `lib/i18n.test.ts` covers the
 * English side and the hreflang pair.
 */
check("…and says where it lives", CARD.url, "/ka/blog");
check("…and which shop it belongs to", CARD.siteName, SITE_NAME);
check("…in Georgian", CARD.locale, "ka_GE");
check("…and has a type, which Facebook needs", CARD.type, "website");

const WITH_IMAGE = og({
  title: "BAMBU", path: "/p/bambu-1262074",
  images: ["https://cdn.example/one.jpg", "https://cdn.example/two.jpg"],
});
check("a product's own photograph wins over the shop's",
  WITH_IMAGE.images, ["https://cdn.example/one.jpg", "https://cdn.example/two.jpg"]);
check("…and keeps the shared fields a page used to lose",
  [WITH_IMAGE.siteName, WITH_IMAGE.locale, WITH_IMAGE.type],
  [SITE_NAME, "ka_GE", "website"]);
check("a path is always absolute from the root", og({ title: "x", path: "blog" }).url, "/ka/blog");
check("rubbish passed as a picture is refused rather than shared",
  og({ title: "x", path: "/x", images: ["", "not-a-url"] }).images, [SHARE_IMAGE]);
check("a gallery is cut to what a card can use",
  (og({ title: "x", path: "/x", images: Array(9).fill("https://cdn.example/a.jpg") })
    .images as string[]).length, 4);
check("a page with no description does not invent one",
  "description" in og({ title: "x", path: "/x" }), false);

check("a card carries the shop's name, which the title template cannot reach",
  (og({ title: "ჩვენ შესახებ", path: "/about" }).title), "ჩვენ შესახებ | ენზა ჰოუმი");
check("…and is not said twice when the title already has it",
  (og({ title: "ენზა ჰოუმი | ავეჯი", path: "/" }).title), "ენზა ჰოუმი | ავეჯი");

const META = pageMeta({ title: "ბლოგი", description: "იდეები", path: "/blog" });
check("a page's canonical and its card name the same address",
  [META.alternates?.canonical, (META.openGraph as Record<string, unknown>).url],
  ["/ka/blog", "/ka/blog"]);
check("…and the page title keeps the template's job",
  META.title, "ბლოგი");

// 🔴 2,604 of 3,204 visible products have no subtitle, and every one of their
// titles read „name —  | ენზა ჰოუმი" on the live site until 2026-11-19
check("no subtitle leaves no dangling separator",
  productTitle("მატრასი 060x120", null), "მატრასი 060x120");
check("an empty subtitle is the same as none",
  productTitle("მატრასი 060x120", ""), "მატრასი 060x120");
check("a whitespace-only subtitle is the same as none",
  productTitle("მატრასი 060x120", "   "), "მატრასი 060x120");
check("undefined is the same as none",
  productTitle("მატრასი 060x120", undefined), "მატრასი 060x120");
check("a real subtitle is joined with an em dash",
  productTitle("NETHA", "კედლის მოდული"), "NETHA — კედლის მოდული");
check("both sides are trimmed",
  productTitle("  NETHA  ", "  კედლის მოდული  "), "NETHA — კედლის მოდული");
check("a name that itself contains a dash is left alone",
  productTitle("მატრასი 070x120 — ტესტ", ""), "მატრასი 070x120 — ტესტ");

console.log(`share: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
