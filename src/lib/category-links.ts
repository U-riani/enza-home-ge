/**
 * Hard-coded category links, checked against the shop that exists
 * (owner's report, 2026-12-02).
 *
 * 🔴 THE FAILURE THIS FIXES. The footer columns, the home-page tiles, the
 * split banners and the hero slides each carry a `/products/…` address
 * written by hand when the site was built, and the categories moved on
 * without them. MEASURED on production: it offered twelve paths the shop no
 * longer has — the whole „დამატებითი ავეჯი" (`extra`) branch, `dining/tv-units`,
 * `dining/dining-sets` — seven of them linked from the home page, every one
 * answering 404. In the other direction it had never heard of the
 * twenty-nine paths the owner has since created in the panel, „მაგიდა" and
 * „სკამი" among them. So the site listed categories whose pages brought
 * nothing, and could never list a new one: exactly what was reported.
 *
 * The rule is deliberately narrow — a link is kept when the live tree has it,
 * and left alone when it is not a category at all. Editorial links („ჩვენს
 * შესახებ", „მიწოდების პოლიტიკა") are never touched.
 *
 * What happens to a DEAD one depends on what is wrapped around it, and that
 * is a judgement rather than a rule:
 *
 *   · a list whose label IS the category name — a footer column, a tile
 *     captioned „ჟურნალის მაგიდები" — drops the entry. A caption that names a
 *     category while leading somewhere else is a worse answer than one link
 *     fewer;
 *   · a hero slide or a split banner is artwork, a headline and a call to
 *     action. Dropping it leaves a hole in the page, so its address falls
 *     back to `/products` — the whole shop, which is true for every one of
 *     them and is never a 404.
 *
 * Pure, and free of `server-only`: every caller is a client component and
 * this rule is the part worth testing.
 */
import type { Category } from "@/data/catalog";

export type FooterLink = { label: string; href: string };
export type FooterColumn = { title: string; links: readonly FooterLink[] };

/**
 * The category path a link points at, or null when it is not a listing.
 *
 * `/products` itself is the whole shop and belongs to no category, so it is
 * reported as an empty path and always kept.
 */
export function categoryPath(href: string): string[] | null {
  if (href !== "/products" && !href.startsWith("/products/")) return null;
  return href.slice("/products".length).split("/").filter(Boolean);
}

/** Does the shop have this listing today? */
export function pathIsLive(tree: readonly Category[], parts: readonly string[]): boolean {
  if (parts.length === 0) return true;              // /products
  const category = tree.find((c) => c.slug === parts[0]);
  if (!category) return false;
  if (parts.length === 1) return true;
  if (parts.length > 2) return false;               // the shop has no third level
  return category.subcategories.some((s) => s.slug === parts[1]);
}

/**
 * The columns with every dead category link removed.
 *
 * A column emptied by this disappears with it: an accordion that opens on
 * nothing is worse than one link fewer.
 *
 * 🔴 AN EMPTY TREE REMOVES EVERY CATEGORY LINK, and that is the intended
 * answer rather than an accident. An empty tree means the site could not read
 * its own categories, and in that state it knows of no listing that works —
 * so it offers none, instead of guessing from a list that has been wrong
 * before. The editorial columns are unaffected.
 */
export function liveColumns(
  columns: readonly FooterColumn[],
  tree: readonly Category[],
): FooterColumn[] {
  return columns
    .map((col) => ({
      title: col.title,
      links: col.links.filter((l) => isLiveCategoryHref(l.href, tree)),
    }))
    .filter((col) => col.links.length > 0);
}

/**
 * The address to use for a single editorial call to action.
 *
 * A link that is not a category is returned untouched; a category the shop
 * still has is returned untouched; anything else becomes the whole shop,
 * because a hero slide cannot simply disappear and must not lead to a 404.
 */
export function safeCategoryHref(href: string, tree: readonly Category[]): string {
  const parts = categoryPath(href);
  if (parts === null || pathIsLive(tree, parts)) return href;
  return "/products";
}

/** Does this link lead to a listing the shop still has? */
export function isLiveCategoryHref(href: string, tree: readonly Category[]): boolean {
  const parts = categoryPath(href);
  return parts === null || pathIsLive(tree, parts);
}

/**
 * One column built from the shop itself, so a category created in the panel
 * is linked from the footer the moment it exists.
 *
 * Top level only: a footer column is a short list, and the subcategories are
 * one click further on the page it leads to.
 */
export function categoryColumn(
  title: string,
  allLabel: string,
  tree: readonly Category[],
  max = 12,
): FooterColumn {
  return {
    title,
    links: [
      { label: allLabel, href: "/products" },
      ...tree.slice(0, max).map((c) => ({ label: c.label, href: `/products/${c.slug}` })),
    ],
  };
}
