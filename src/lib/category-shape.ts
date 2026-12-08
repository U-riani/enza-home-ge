/**
 * What a category row looks like, and the questions asked of one.
 *
 * Separated from `categories-admin.ts` only because that file is
 * `server-only` — it holds the writes — and the manager screen is a client
 * component that needs the same answer about the same row. The same split as
 * `taxonomy-shape.ts` and `order-types.ts`, for the same reason: the build
 * refuses a client import of a server module, and a second copy of the rule in
 * the component would be a second answer to one question.
 */

export type CategoryRow = {
  id: string;
  parent_id: string | null;
  slug: string;
  label_ka: string;
  /**
   * The English label (0036), NULL until somebody types one — the menu then
   * shows the Georgian on /en too.
   *
   * It does NOT come from `v_admin_categories`: that view has an explicit
   * column list written in migration 0031, and replacing a view to carry one
   * more column is a migration of its own. `listCategories()` reads it from
   * the base table and merges it in, which needs no migration and no new
   * grant — the panel already reads with the service role.
   */
  label_en: string | null;
  sort_order: number;
  is_active: boolean;
  /**
   * A category the shop itself depends on — today only „სხვა“, where the
   * products of a deleted category land (0040). It can be renamed and
   * reordered; it cannot be deleted, or the next deletion would have nowhere
   * to put anything.
   *
   * Read from the base table beside `label_en`, for the same reason: the view
   * has an explicit column list and replacing it to carry one more column is
   * a migration of its own.
   */
  is_system: boolean;
  parent_slug: string | null;
  parent_label: string | null;
  child_count: number;
  /** products the SITE shows in it (after any hand moves) — a TOP-LEVEL figure */
  product_count: number;
  /** products the spreadsheet still points at — can differ after a move */
  import_count: number;
  extra_count: number;
  /**
   * Products that name this row as their SUBcategory (0033).
   *
   * 🔴 `product_count` is ZERO on every subcategory and always was: it counts
   * products whose category IS this row, and a product's category is always a
   * top-level one — measured, 0 of 3,204 products point at a subcategory. So
   * the panel printed „0 პროდუქტი" on all 57 subcategories, and the delete
   * guard believed it.
   */
  member_count: number;
};

/**
 * How many products are inside a category.
 *
 * Two different columns answer it depending on the level, which is the whole
 * reason this function exists rather than a field reference at each call site:
 * a top-level category owns its products through `category_id`, a subcategory
 * holds them through a slug in `subcategory_slugs`.
 */
export function categoryHolds(c: CategoryRow): number {
  return c.parent_id === null
    ? Math.max(c.product_count, c.import_count)
    : c.member_count;
}

/**
 * Whether this category can be moved under another one.
 *
 * The tree is two levels deep everywhere — the routes, the menus and the
 * breadcrumbs all assume it — so a category that is itself a parent has to
 * stay at the top level. `move_category` (0033) refuses it inside the
 * transaction; this is what lets the screen say so instead of offering the
 * move and then failing.
 */
export function categoryCanBecomeChild(c: CategoryRow): boolean {
  return c.child_count === 0;
}

/** Parents first, then their children — the order the screen draws. */
export function categoryTreeOrder(rows: CategoryRow[]): CategoryRow[] {
  const tops = rows.filter((r) => r.parent_id === null);
  return tops.flatMap((top) => [top, ...rows.filter((r) => r.parent_id === top.id)]);
}

/**
 * What deleting this category would do to the products inside it, in the
 * owner's words — so the confirmation says it BEFORE the click, not after
 * (owner's request, 2026-12-02).
 *
 * 🔴 The two levels are different deletions and the sentence has to be too.
 * A top-level category has nowhere to leave its products, so they move to
 * „სხვა“; a subcategory's products are in the parent and stay there, losing
 * only the slug that named this row. Telling an owner that 606 products are
 * about to „move to სხვა" when they are not would be worse than saying
 * nothing.
 */
export function categoryDeleteEffect(c: CategoryRow): string {
  if (c.parent_id === null) {
    const n = Math.max(c.product_count, c.import_count);
    const extra = c.extra_count > 0
      ? ` ${c.extra_count} პროდუქტს მოეხსნება დამატებითი კატეგორია.` : "";
    return n > 0
      ? `${n} პროდუქტი გადავა კატეგორიაში „სხვა“.${extra}`
      : `პროდუქტები არ არის.${extra}`;
  }
  const extra = c.extra_count > 0
    ? ` ${c.extra_count} პროდუქტს მოეხსნება დამატებითი კატეგორია.` : "";
  return c.member_count > 0
    ? `${c.member_count} პროდუქტი დარჩება კატეგორიაში „${c.parent_label ?? "მშობელი"}“ — მოეხსნება მხოლოდ ეს ქვეკატეგორია.${extra}`
    : `პროდუქტები არ არის.${extra}`;
}
