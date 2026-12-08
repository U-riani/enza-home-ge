/**
 * A category the site offers must have a page that works (owner's report,
 * 2026-12-02).
 *
 * The tree below is the shape production actually had on that day: `tables`
 * and `chairs` created in the panel, the whole `extra` branch gone, and
 * `dining` without the two subcategories the footer still advertised.
 */
import {
  categoryColumn, categoryPath, isLiveCategoryHref, liveColumns, pathIsLive,
  safeCategoryHref, type FooterColumn,
} from "@/lib/category-links";
import type { Category } from "@/data/catalog";
import { readFileSync } from "node:fs";
import { FOOTER_COLUMNS } from "@/data/site";

let failed = 0;
const ok = (what: string, cond: boolean) => {
  if (!cond) { failed += 1; console.log(`FAIL  ${what}`); } else console.log(`ok    ${what}`);
};

const TREE: Category[] = [
  { slug: "soft", label: "მისაღები", subcategories: [
    { slug: "poufs", label: "პუფი" }, { slug: "armchairs", label: "სავარძელი" }] },
  { slug: "dining", label: "სასადილო", subcategories: [
    { slug: "chairs-wood", label: "სკამი" }] },
  { slug: "tables", label: "მაგიდა", subcategories: [
    { slug: "coffee-tables", label: "ყავის მაგიდა" }] },
  { slug: "chairs", label: "სკამი", subcategories: [] },
];

// ------------------------------------------------------------ categoryPath
ok("an editorial page is not a category", categoryPath("/about/careers") === null);
ok("the contact page is not a category", categoryPath("/contact") === null);
ok("the whole shop is a category path with no parts",
  JSON.stringify(categoryPath("/products")) === "[]");
ok("a category", JSON.stringify(categoryPath("/products/soft")) === '["soft"]');
ok("a subcategory",
  JSON.stringify(categoryPath("/products/soft/poufs")) === '["soft","poufs"]');
/** „/productsomething" is not „/products/…" and must not be mistaken for one. */
ok("a path that merely starts with the same letters is not a category",
  categoryPath("/products-feed.xml") === null);

// -------------------------------------------------------------- pathIsLive
ok("the whole shop is always there", pathIsLive(TREE, []));
ok("a category the shop has", pathIsLive(TREE, ["tables"]));
ok("a category created in the panel", pathIsLive(TREE, ["chairs"]));
ok("a subcategory the shop has", pathIsLive(TREE, ["tables", "coffee-tables"]));
ok("🔴 a category the shop lost", !pathIsLive(TREE, ["extra"]));
ok("🔴 a subcategory the shop lost", !pathIsLive(TREE, ["dining", "tv-units"]));
ok("a real subcategory under the wrong parent",
  !pathIsLive(TREE, ["dining", "coffee-tables"]));
ok("the shop has no third level", !pathIsLive(TREE, ["tables", "coffee-tables", "x"]));
ok("nothing is live when the tree could not be read", !pathIsLive([], ["soft"]));

// ------------------------------------------------------------- liveColumns
const COLUMNS: FooterColumn[] = [
  { title: "ენზა ჰოუმი", links: [
    { label: "ჩვენს შესახებ", href: "/about" },
    { label: "კონტაქტი", href: "/contact" }] },
  { title: "პოპულარული", links: [
    { label: "პუფი", href: "/products/soft/poufs" },
    { label: "TV მოდული", href: "/products/dining/tv-units" },
    { label: "ჟურნალის მაგიდა", href: "/products/extra/coffee-tables" }] },
  { title: "მხოლოდ მკვდარი", links: [
    { label: "დამატებითი ავეჯი", href: "/products/extra" }] },
];
const live = liveColumns(COLUMNS, TREE);
ok("the editorial column is untouched",
  live[0].title === "ენზა ჰოუმი" && live[0].links.length === 2);
ok("🔴 the dead category links are gone", live[1].links.length === 1
  && live[1].links[0].href === "/products/soft/poufs");
ok("a column left with nothing disappears with its links", live.length === 2);
ok("an unreadable tree leaves the editorial column and no categories",
  liveColumns(COLUMNS, []).length === 1);

// ----------------------------------------------------------- categoryColumn
const built = categoryColumn("კატეგორიები", "ყველა პროდუქტი", TREE);
ok("the column opens with the whole shop", built.links[0].href === "/products");
ok("every live category is linked, new ones included",
  built.links.map((l) => l.href).join(",")
    === "/products,/products/soft,/products/dining,/products/tables,/products/chairs");
ok("the labels are the owner's own",
  built.links[4].label === "სკამი");
ok("a long tree is cut to the column's length",
  categoryColumn("x", "all", TREE, 2).links.length === 3);
ok("an unreadable tree leaves only the whole shop",
  categoryColumn("x", "all", []).links.length === 1);

// --------------------------------------------------------- safeCategoryHref
/**
 * A hero slide and a split banner are artwork with a headline: dropping one
 * leaves a hole in the home page, so a dead category sends the visitor to the
 * whole shop. Production had two of these — a hero slide pointing at
 * `extra/kitchen-tables` and a banner at `dining/dining-sets`.
 */
ok("a live category is left exactly as written",
  safeCategoryHref("/products/tables/coffee-tables", TREE) === "/products/tables/coffee-tables");
ok("🔴 a deleted category becomes the whole shop, never a 404",
  safeCategoryHref("/products/extra/kitchen-tables", TREE) === "/products");
ok("🔴 …and so does a deleted subcategory",
  safeCategoryHref("/products/dining/dining-sets", TREE) === "/products");
ok("a page that is not a category is never rewritten",
  safeCategoryHref("/contact", TREE) === "/contact");
ok("an unreadable tree sends every category link to the shop",
  safeCategoryHref("/products/soft", []) === "/products");

// -------------------------------------------------------- isLiveCategoryHref
ok("a tile captioned with a live category stays",
  isLiveCategoryHref("/products/tables", TREE));
ok("🔴 a tile captioned with a deleted category goes",
  !isLiveCategoryHref("/products/extra/coffee-tables", TREE));
ok("a tile that is not a category is never judged",
  isLiveCategoryHref("/stores", TREE));

// ------------------------------------------- the real files, against the rule
/**
 * 🔴 THE REGRESSION ITSELF. `FOOTER_COLUMNS` is still a literal and may still
 * drift — that is allowed, because nothing renders it unchecked any more.
 * What must stay true is that the footer passes it through `liveColumns`, so
 * drift can never again reach a visitor as a 404.
 */
const footer = readFileSync("src/components/layout/Footer.tsx", "utf8");
ok("the footer measures its links against the live tree",
  footer.includes("liveColumns(") && footer.includes("useCategoryTree()"));
ok("…and never maps the literal straight into the markup",
  !/FOOTER_COLUMNS\.map\(/.test(footer));
ok("the literal still has category links for the rule to check",
  FOOTER_COLUMNS.some((c) => c.links.some((l) => l.href.startsWith("/products/"))));

/**
 * Every other surface that carries a hand-written category address. These
 * four files are the whole set — `grep -rn 'href: "/products/' src/data`
 * finds links only in site.ts, home.ts and hero.ts, and these are the
 * components that render them.
 */
for (const [file, needle] of [
  ["src/components/home/DualSlider.tsx", "isLiveCategoryHref("],
  ["src/components/home/SplitBanner.tsx", "safeCategoryHref("],
  ["src/components/home/HeroSlider.tsx", "safeCategoryHref("],
] as const) {
  const text = readFileSync(file, "utf8");
  ok(`${file.split("/").pop()} checks its category link`,
    text.includes(needle) && text.includes("useCategoryTree()"));
}

/**
 * 🔴 The tiles are filtered, never re-indexed: `tileSlot` keys an uploaded
 * replacement image by a tile's position in the PUBLISHED list, so hiding a
 * tile must not shift the slot of the ones after it.
 */
const dual = readFileSync("src/components/home/DualSlider.tsx", "utf8");
ok("a hidden tile does not move another tile's media slot",
  dual.includes("tiles.indexOf(t)") && !dual.includes("shown.indexOf(t)"));

console.log(failed === 0 ? "\ncategory-links: all checks passed" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
