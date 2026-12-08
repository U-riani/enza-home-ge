import { type Category } from "@/data/catalog";

/**
 * The shape of the category tree, and every question asked of it.
 *
 * Separated from `taxonomy.ts` only because that file is `server-only` — it
 * holds the database read — and these are pure functions that decide what the
 * breadcrumb says, which routes exist and which category a path belongs to.
 * Decisions want tests, and a test cannot import a `server-only` module.
 */

export type CategoryRow = {
  id: string;
  slug: string;
  label_ka: string;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
};

/**
 * Order: `sort_order` first because that is the owner's own arrangement, then
 * the label, so two categories that were never deliberately ordered still come
 * out the same way on every render instead of in whatever order Postgres felt
 * like returning.
 */
function byOrder(a: CategoryRow, b: CategoryRow) {
  return a.sort_order - b.sort_order || a.label_ka.localeCompare(b.label_ka, "ka");
}

/**
 * Rows to a two-level tree.
 *
 * `is_active = false` is how the panel HIDES a category without deleting it,
 * so inactive rows never reach the site — and an inactive PARENT takes its
 * children with it, or the shop would keep a subcategory in the menu under a
 * heading that is no longer there.
 */
export function buildTree(rows: CategoryRow[]): Category[] {
  const active = rows.filter((r) => r.is_active);
  const tops = active.filter((r) => r.parent_id === null).sort(byOrder);

  return tops.map((top) => ({
    slug: top.slug,
    label: top.label_ka,
    subcategories: active
      .filter((r) => r.parent_id === top.id)
      .sort(byOrder)
      .map((s) => ({ slug: s.slug, label: s.label_ka })),
  }));
}

/** The same lookup `CATEGORY_BY_SLUG` gave, over whichever tree is in force. */
export function categoryBySlug(tree: Category[], slug?: string) {
  if (!slug) return undefined;
  return tree.find((c) => c.slug === slug);
}

export function subcategoryIn(tree: Category[], category?: string, sub?: string) {
  const c = categoryBySlug(tree, category);
  if (!c || !sub) return undefined;
  return c.subcategories.find((s) => s.slug === sub);
}

/** Breadcrumb trail, in the shape `<Breadcrumb>` already takes. */
export function trailIn(tree: Category[], category?: string, sub?: string) {
  const out = [{ label: "პროდუქცია", href: "/products" }];
  const c = categoryBySlug(tree, category);
  if (!c) return out;
  out.push({ label: c.label, href: `/products/${c.slug}` });
  const s = subcategoryIn(tree, category, sub);
  if (s) out.push({ label: s.label, href: `/products/${c.slug}/${s.slug}` });
  return out;
}

export function labelIn(tree: Category[], category?: string, sub?: string) {
  const c = categoryBySlug(tree, category);
  if (!c) return "ყველა პროდუქტი";
  return subcategoryIn(tree, category, sub)?.label ?? c.label;
}

/** Every category/subcategory route, for `generateStaticParams`. */
export function routesIn(tree: Category[]): string[][] {
  const out: string[][] = [[]];
  for (const c of tree) {
    out.push([c.slug]);
    for (const s of c.subcategories) out.push([c.slug, s.slug]);
  }
  return out;
}
