/**
 * Product taxonomy — the presentation layer that sits beside it.
 *
 * 🔴 THE TREE ITSELF IS NOT HERE ANY MORE. It was: a literal of 66 paths that
 * `taxonomy.ts` and `CatalogueProvider` fell back to whenever the database
 * read failed or came back empty. By 2026-12-02 it had drifted twelve paths
 * out of date — it still offered the whole „დამატებითი ავეჯი" (`extra`)
 * branch and `dining/tv-units`, whose pages answer 404, and had never heard
 * of „მაგიდა" or „სკამი", which hold 273 and 82 products — so falling back to
 * it put categories on the site whose pages brought nothing. It was deleted
 * rather than corrected: a second copy of the taxonomy is wrong again the
 * next time the owner touches the panel, and `tests/live-taxonomy.sh` now
 * refuses to let one come back.
 *
 * The tree comes from `product_categories` through `src/lib/taxonomy.ts`.
 * What stays here is grouping and imagery, which are keyed BY slug and hold
 * no slugs of their own that the site routes on.
 */

export type Subcategory = { slug: string; label: string };
export type Category = { slug: string; label: string; subcategories: Subcategory[] };

/**
 * `CATEGORY_BY_SLUG`, `findSubcategory` and `catalogTrail` used to live here.
 *
 * They were removed with 0031 rather than left as wrappers: each one answered
 * from the COMPILED tree, and a lookup that silently ignores the owner's own
 * categories is worse than no lookup at all. Their replacements take the tree
 * as an argument and live in `src/lib/taxonomy.ts`, beside the read that
 * produces it.
 */

/**
 * Mega-menu grouping.
 *
 * The reference groups a category's subcategories under headings — ÖLÇÜYE GÖRE,
 * SERİLERE GÖRE, TÜRE GÖRE and so on. Products stay mapped to flat
 * subcategory slugs; this is purely the presentation layer that reproduces the
 * reference's three-level menu.
 */
export type MenuGroup = { title: string; subcategories: string[] };

export const MENU_GROUPS: Record<string, MenuGroup[]> = {
  soft: [
    { title: "ზომის მიხედვით", subcategories: ["armchairs", "sofa-2", "sofa-3"] },
    { title: "სერიის მიხედვით", subcategories: ["sofa-sets", "corner-sofas"] },
    { title: "ტიპის მიხედვით", subcategories: ["sofa-beds", "corner-sofas", "armchairs", "poufs", "tv-chairs"] },
  ],
  dining: [
    { title: "სერიის მიხედვით", subcategories: ["dining-sets", "tv-units", "tv-stands"] },
    { title: "კონსოლები და ვიტრინები", subcategories: ["consoles"] },
    { title: "მაგიდები", subcategories: ["tables", "tables-ext"] },
    { title: "სკამები", subcategories: ["chairs-wood", "chairs-metal"] },
    { title: "სარკეები", subcategories: ["mirrors"] },
  ],
  bedroom: [
    { title: "სერიის მიხედვით", subcategories: ["bedroom-sets"] },
    { title: "კარადები", subcategories: ["wardrobes"] },
    { title: "საწოლები და ბაზები", subcategories: ["beds"] },
    { title: "კომოდები და ტუმბოები", subcategories: ["dressers", "nightstands"] },
    { title: "სატუალეტო მაგიდები", subcategories: ["vanities"] },
    { title: "სარკეები", subcategories: ["mirrors"] },
  ],
  extra: [
    { title: "მაგიდები", subcategories: ["coffee-tables", "side-tables", "nested-tables"] },
    { title: "სამზარეულო", subcategories: ["kitchen-tables", "kitchen-chairs"] },
    { title: "წიგნის თაროები", subcategories: ["bookcases"] },
    { title: "პუფები და მერხები", subcategories: ["poufs"] },
  ],
  youth: [
    { title: "სერიის მიხედვით", subcategories: ["youth-sets"] },
    { title: "საწოლები", subcategories: ["youth-beds"] },
    { title: "სამუშაო ზონა", subcategories: ["desks", "desk-chairs"] },
    { title: "თაროები", subcategories: ["bookcases"] },
  ],
  mattress: [
    { title: "მასალისა და სერიის მიხედვით", subcategories: ["pocket", "visco", "hybrid", "dht"] },
  ],
  textile: [
    { title: "საძინებელი", subcategories: ["bedding", "pillows", "duvets", "blankets"] },
    { title: "აბაზანა", subcategories: ["towels"] },
  ],
  rugs: [
    { title: "კოლექციის მიხედვით", subcategories: ["natura", "verla"] },
    { title: "სტილის მიხედვით", subcategories: ["modern"] },
    { title: "შემადგენლობის მიხედვით", subcategories: ["wool"] },
  ],
  lighting: [
    { title: "ტიპის მიხედვით", subcategories: ["chandeliers", "floor-lamps", "table-lamps"] },
  ],
  accessories: [
    { title: "ტიპის მიხედვით", subcategories: ["vases", "objects", "wall-art", "plates", "candles"] },
  ],
};

/** Promo artwork pinned to the right of each category's mega menu, as on the reference. */
export const CATEGORY_PROMO: Record<string, { image: string; alt: string }> = {
  soft: {
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/7feb6a0a-808a-4d55-9f4c-bf96938d33ab.png",
    alt: "რბილი ავეჯის კომპლექტები",
  },
  dining: {
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/f966eb4f-166f-4992-8f14-4fc5740bffb2.png",
    alt: "სასადილო ოთახები",
  },
  bedroom: {
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/78b31b45-4726-456c-bb08-4e74df7e3425.png",
    alt: "საძინებლები",
  },
  extra: {
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/233f5900-066e-4d0a-828e-5343fcee515a.png",
    alt: "დამატებითი ავეჯი",
  },
  youth: {
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/40d65ed6-b206-4cfd-a8b2-683dd5f1afc2.png",
    alt: "ახალგაზრდული ოთახი",
  },
  mattress: {
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/5a98e6b1-00b0-43a1-928a-741a06ed1850.png",
    alt: "მატრასები",
  },
  rugs: {
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/f6faf920-dc98-4909-a3fa-8c3baa3628a1.png",
    alt: "ხალიჩები",
  },
  lighting: {
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/df890b1a-a1d1-4863-831a-c86afe5d1ff9.png",
    alt: "განათება",
  },
};

/**
 * Groups for a category, with any subcategory that carries no products dropped.
 *
 * Takes the CATEGORY rather than its slug (0031): the tree the menus render is
 * the owner's, read from the database, and looking the slug up in the compiled
 * `CATEGORY_BY_SLUG` would have silently returned the old subcategories — or
 * nothing at all for a category created in the panel.
 *
 * A category with no entry in `MENU_GROUPS` gets one group holding everything
 * under it, which is what makes a newly created category produce a usable mega
 * menu with no further work.
 */
export function menuGroupsFor(cat: Category | undefined) {
  if (!cat) return [];
  const known = new Map(cat.subcategories.map((s) => [s.slug, s]));
  return (MENU_GROUPS[cat.slug] ?? [{ title: cat.label, subcategories: cat.subcategories.map((s) => s.slug) }])
    .map((g) => ({
      title: g.title,
      items: g.subcategories.map((slug) => known.get(slug)).filter((s): s is NonNullable<typeof s> => Boolean(s)),
    }))
    .filter((g) => g.items.length > 0);
}
