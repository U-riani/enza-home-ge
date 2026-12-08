import "server-only";
import { cache } from "react";
import { selectAll } from "@/lib/supabase";
import type { Category } from "@/data/catalog";
import { buildTree, type CategoryRow } from "@/lib/taxonomy-shape";
import { localisedCatalogue } from "@/lib/catalogue-terms";
import { currentLocale } from "@/lib/locale-server";

export {
  buildTree, categoryBySlug, labelIn, routesIn, subcategoryIn, trailIn,
} from "@/lib/taxonomy-shape";

/**
 * The category tree the SITE renders — read from the database.
 *
 * 🔴 WHY THIS FILE EXISTS. Until now the taxonomy was `src/data/catalog.ts`,
 * a TypeScript literal: the menu, the routes, the breadcrumb and the sidebar
 * all came from it, while `product_categories` in the database was used only
 * to map a product's `category_id` to a slug. That split was invisible until
 * the owner asked to manage categories from the panel — because in that
 * arrangement creating a category writes a row that NOTHING renders, renaming
 * one changes a label nobody sees, and the only way to publish either is a
 * developer and a deploy.
 *
 * So the database becomes the source. The literal used to be the FALLBACK,
 * and that is what this file no longer does:
 *
 * 🔴 THE COMPILED TREE WAS RESURRECTING A SHOP THAT NO LONGER EXISTS.
 * `CATEGORIES` was written when the site was built, and the owner has since
 * moved the catalogue around in the panel. MEASURED on production, 2026-12-02:
 * the literal holds twelve paths the shop no longer has — the whole
 * „დამატებითი ავეჯი" (`extra`) branch, `dining/tv-units`, `dining/dining-sets`
 * — and knows nothing of the twenty-nine the owner has created, „მაგიდა" and
 * „სკამი" among them. Serving it on a hiccup does not keep the menu „slightly
 * stale": it puts categories in the menu whose pages answer 404, and hides
 * the ones that work. That is the reported bug — a category on the site whose
 * page brings no products.
 *
 * What replaces it is the last tree this process actually read. A hiccup
 * mid-render still keeps a real menu, and a process that has never managed to
 * read one offers no categories at all rather than a wrong list — the same
 * answer `lib/catalogue.ts` gives for the same reason: „far better than
 * falling back to a stale compiled copy".
 *
 * `is_active = false` is how the panel HIDES a category without deleting it,
 * so inactive rows never reach the site. The products stay where they are and
 * stay findable by search and by direct link; what disappears is the menu
 * entry and the listing page.
 *
 * Cached for an hour like the rest of the catalogue, and `revalidatePath` in
 * the admin write route clears it the moment something changes — so the owner
 * sees their own edit immediately rather than being told to wait.
 */

const TAXONOMY_TTL = 3600;

/**
 * The last tree this process read successfully.
 *
 * Module scope, like `lib/catalogue.ts`'s memo and for the same reason: one
 * build renders thousands of pages in a worker, and a single failed read in
 * the middle of that must not change what the menu says. Empty until the
 * first successful read, which is the honest answer — this process has not
 * been told what the categories are.
 */
let lastGood: Category[] = [];

export const categoryTree = cache(async (): Promise<Category[]> => {
  const rows = await selectAll<CategoryRow & { label_en?: string | null }>(
    "product_categories?select=id,slug,label_ka,label_en,parent_id,sort_order,is_active" +
      "&order=sort_order,label_ka,id",
    TAXONOMY_TTL,
  );
  if (!rows || rows.length === 0) return lastGood;
  /**
   * The label is resolved BEFORE the tree is built (0036), so the menu, the
   * breadcrumb, the sidebar and the sitemap all read one answer. The order is
   * deliberately still by `label_ka`: a category must not change places in the
   * menu because it was translated.
   *
   * The slug is untouched and always will be — it is the address.
   */
  const locale = await currentLocale();
  const tree = buildTree(
    rows.map((r) => ({ ...r, label_ka: localisedCatalogue(locale, r.label_ka, r.label_en) })),
  );
  if (tree.length === 0) return lastGood;
  lastGood = tree;
  return tree;
});
