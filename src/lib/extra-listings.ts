/**
 * „დამატებითი კატეგორიები" — the hand-added memberships, on their way to a
 * listing (owner's report, 2026-12-02).
 *
 * The panel has offered extra categories since 0027 and promises on screen
 * that „პროდუქტი მთავარის გარდა სხვა კატეგორიებშიც გამოჩნდება". Nothing on
 * the storefront read them: every listing filters `effective_category_id`,
 * which is the product's single HOME, so 358 products that somebody placed by
 * hand were invisible to customers.
 *
 * 🔴 WHICH LISTING A MEMBERSHIP MEANS IS DECIDED IN SQL, NOT HERE. A
 * subcategory membership belongs on its parent's page as well as its own, and
 * that rule is stated once in `v_product_extra_listings` (0039) because the
 * menu counts need the same answer — a count that disagrees with the listing
 * it labels is the most expensive kind of bug this shop has had. What is left
 * for this file is matching a row to the page being rendered, and nothing else.
 *
 * Pure and free of `server-only` on purpose: the listing rule is the thing
 * worth testing, and a test cannot import a module that refuses to load
 * outside a server render.
 */

/**
 * One row of `v_product_extra_listings`: a product, and a page it belongs on.
 *
 * 🔴 THE PRODUCT IS NAMED BY ITS SLUG, NOT ITS UUID, and the view publishes
 * both. `Product.id` in this application is `products.slug` — the /p/<slug>
 * address — while `products.id` is the uuid the database joins on. The first
 * version of this file took the uuid and compared it with `Product.id`: it
 * matched nothing, every listing stayed exactly as empty as before, and no
 * read failed anywhere. `product_id` is deliberately NOT declared here, so
 * reaching for it again does not compile.
 */
export type ExtraListingRow = {
  product_slug: string;
  category_slug: string;
  subcategory_slug: string | null;
};

/**
 * The page, as one comparable string.
 *
 * A subcategory slug is unique only within its parent — `mirrors` exists under
 * both `dining` and `bedroom`, and `bookcases` under three parents in
 * production — so a bare sub slug can never be the key. `products.subcategory_slugs`
 * carries the same warning in the database.
 */
export function listingKey(category: string, sub?: string | null): string {
  return sub ? `${category}/${sub}` : category;
}

/**
 * The products a hand-added membership puts on this page.
 *
 * A Set rather than a list: both callers ask „is this product one of them",
 * once per product in the catalogue. It holds SLUGS — see `ExtraListingRow`.
 */
export function extraMembers(
  rows: readonly ExtraListingRow[] | null | undefined,
  category?: string,
  sub?: string,
): Set<string> {
  const out = new Set<string>();
  // no category means „the whole shop", which every product is already in
  if (!category) return out;
  const want = listingKey(category, sub);
  for (const r of rows ?? []) {
    if (!r?.product_slug) continue;
    if (listingKey(r.category_slug, r.subcategory_slug) === want) out.add(r.product_slug);
  }
  return out;
}

/**
 * Is this product on the page through its OWN category?
 *
 * The condition the listing has always used, lifted out so the two reads — the
 * memoised catalogue and the narrow query — cannot drift apart on it.
 */
export function isHomeMember(
  product: { category: string; subcategories: string[] },
  category?: string,
  sub?: string,
): boolean {
  if (category && product.category !== category) return false;
  if (sub && !product.subcategories.includes(sub)) return false;
  return true;
}

/**
 * The home rows and the extra rows as one listing, in one order.
 *
 * Deduplicated by id, because a product whose home is `tables` AND which
 * carries an extra membership in one of that category's subcategories is
 * returned by both reads — and a card drawn twice is worse than a card
 * missing. Sorted by `sku` then `id`, which is the order the database itself
 * was asked for, so a listing does not reshuffle because a membership was
 * added.
 */
export function mergeListingRows<T extends { id: string; sku: string }>(
  home: readonly T[],
  extra: readonly T[],
): T[] {
  const byId = new Map<string, T>();
  for (const row of home) byId.set(row.id, row);
  for (const row of extra) if (!byId.has(row.id)) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) =>
    a.sku === b.sku ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      : a.sku < b.sku ? -1 : 1);
}
