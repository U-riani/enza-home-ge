import { type CardProduct } from "@/data/product-shape";
import { type Category } from "@/data/catalog";
import { COLOUR_FAMILIES, colourFamily } from "@/lib/colour-names";
import { compareSizes, sizeValue } from "@/lib/size-filter";
import { availabilityForQuantity, type AvailabilityState } from "./availability";

export type SortKey = "default" | "price" | "-price" | "newcomers" | "stock";

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "default", label: "რეკომენდებული" },
  { value: "stock", label: "ჯერ მარაგში არსებული" },
  { value: "price", label: "ფასი: დაბლიდან მაღლა" },
  { value: "-price", label: "ფასი: მაღლიდან დაბლა" },
  { value: "newcomers", label: "ახალი პროდუქტები" },
];

export function productsIn<T extends CardProduct>(
  items: T[],
  category?: string,
  sub?: string,
): T[] {
  return items.filter(
    (p) =>
      (!category || p.category === category) &&
      (!sub || p.subcategories.includes(sub)),
  );
}

export function productById<T extends CardProduct>(items: T[], id: string): T | undefined {
  return items.find((p) => p.id === id);
}

export function productBySku<T extends CardProduct>(items: T[], sku: string): T | undefined {
  return items.find((p) => p.sku === sku);
}

/** Same subcategory first, then the rest of the category. */
export function relatedProducts<T extends CardProduct>(
  items: T[],
  product: CardProduct,
  limit = 10,
): T[] {
  const sameSub = items.filter(
    (p) => p.id !== product.id && p.subcategories.some((s) => product.subcategories.includes(s)),
  );
  const sameCat = items.filter(
    (p) => p.id !== product.id && p.category === product.category && !sameSub.includes(p),
  );
  return [...sameSub, ...sameCat].slice(0, limit);
}

/** Product counts per category and per subcategory, for the sidebar. */
export function catalogCounts(items: CardProduct[]) {
  const category = new Map<string, number>();
  const sub = new Map<string, number>();
  for (const p of items) {
    category.set(p.category, (category.get(p.category) ?? 0) + 1);
    for (const s of p.subcategories) {
      const key = `${p.category}/${s}`;
      sub.set(key, (sub.get(key) ?? 0) + 1);
    }
  }
  return { category, sub, total: items.length };
}

// --------------------------------------------------------------------- facets
export type Facets = {
  price: string[];
  color: string[];
  /**
   * Canonical size values („160x200"), never the catalogue's raw spelling.
   * `sizeValue` decides what counts as one — see `lib/size-filter.ts`.
   */
  size: string[];
  availability: AvailabilityState[];
};

export const EMPTY_FACETS: Facets = { price: [], color: [], availability: [], size: [] };

export const PRICE_BUCKETS = [
  { value: "0-200", min: 0, max: 200, label: "0 – 200 ₾" },
  { value: "200-800", min: 200, max: 800, label: "200 – 800 ₾" },
  { value: "800-2000", min: 800, max: 2000, label: "800 – 2 000 ₾" },
  { value: "2000-4000", min: 2000, max: 4000, label: "2 000 – 4 000 ₾" },
  { value: "4000-8000", min: 4000, max: 8000, label: "4 000 – 8 000 ₾" },
  { value: "8000-9999999", min: 8000, max: 9999999, label: "8 000 ₾ +" },
];

/**
 * Resolves a SKU's published price, or null when the owner has not published
 * one. Price filtering and price sorting run through this and NEVER through
 * `product.price`, which is unconfirmed legacy data: bucketing or ordering the
 * listing by it would rank the catalogue on invented figures.
 */
export type PriceLookup = (sku: string) => number | null;

const NO_PRICES: PriceLookup = () => null;

/**
 * Resolves a SKU's live sellable stock, or null when the live source has no
 * row for it.
 *
 * The same reason `PriceLookup` exists. Availability filtering, counting and
 * sorting read the ERP's figure through this, never the Excel snapshot baked
 * into `src/data/inventory.ts`: on 2026-10-21 that snapshot had the listing
 * offering "მარაგშია (116)" while the ERP had 794 products in stock — and the
 * cards beside the filter, which read live stock, were contradicting the
 * number on the checkbox.
 *
 * `null` means "no row", NOT "none in stock": it falls through to the Master
 * file's lead-time answer, which is what keeps the unlinked half of the
 * catalogue sellable (§12).
 */
export type StockLookup = (sku: string) => number | null;

/** No live figures: every SKU answers from the snapshot, as before. */
const NO_STOCK: StockLookup = () => null;

/**
 * Resolves a SKU's size as the product page itself shows it.
 *
 * The same reason `PriceLookup` and `StockLookup` exist: the size a customer
 * ticks has to mean the same thing wherever the listing was rendered, and it
 * has to be the size the product page then prints. The listing supplies
 * `Product.sizeName`, which `assemble` resolves identically on both paths —
 * and NOT `dimensions.size`, which is filled from a table only a build reads
 * in full; see the note on `sizeName` for the day that cost us.
 */
export type SizeLookup = (sku: string) => string | null;

/** No sizes: the size facet then matches nothing and counts nothing. */
const NO_SIZES: SizeLookup = () => null;

/** One product's state, from whichever source the caller supplied. */
function stateOf(sku: string, stockOf: StockLookup): AvailabilityState {
  return availabilityForQuantity(sku, stockOf(sku)).state;
}

export function applyFacets<T extends CardProduct>(
  items: T[],
  f: Facets,
  priceOf: PriceLookup = NO_PRICES,
  stockOf: StockLookup = NO_STOCK,
  sizeOf: SizeLookup = NO_SIZES,
): T[] {
  let out = items;
  if (f.price.length) {
    const buckets = PRICE_BUCKETS.filter((b) => f.price.includes(b.value));
    out = out.filter((p) => {
      const v = priceOf(p.sku);
      return v !== null && buckets.some((b) => v >= b.min && v < b.max);
    });
  }
  if (f.color.length) {
    // matched by family: a chip that says „ლურჯი" has to find the products
    // whose colour is spelled „მუქი ლურჯი" or „ინდიგო" as well
    out = out.filter((p) =>
      p.colors.some((c) => f.color.includes(colourFamily(c.name) ?? c.name)));
  }
  if (f.size.length) {
    // canonical on BOTH sides, so „090x190 სმ" is found by the „90x190" chip
    // instead of sitting in a chip of its own
    out = out.filter((p) => {
      const v = sizeValue(sizeOf(p.sku));
      return v !== null && f.size.includes(v);
    });
  }
  if (f.availability.length) {
    out = out.filter((p) => f.availability.includes(stateOf(p.sku, stockOf)));
  }
  return out;
}

export function sortProducts<T extends CardProduct>(
  items: T[],
  key: SortKey,
  priceOf: PriceLookup = NO_PRICES,
  stockOf: StockLookup = NO_STOCK,
): T[] {
  const copy = [...items];
  // unpriced products keep their relative order and sink to the end rather
  // than being ordered by an unconfirmed catalogue figure
  const byPrice = (dir: 1 | -1) => (a: T, b: T) => {
    const x = priceOf(a.sku);
    const y = priceOf(b.sku);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x - y) * dir;
  };
  switch (key) {
    case "price":
      return copy.sort(byPrice(1));
    case "-price":
      return copy.sort(byPrice(-1));
    case "newcomers":
      return copy.sort((a, b) => Number(b.isNew) - Number(a.isNew));
    case "stock":
      // "ჯერ მარაგში არსებული" must order by what is on the shelf now, not by
      // what a file said in September
      return copy.sort(
        (a, b) =>
          availabilityForQuantity(b.sku, stockOf(b.sku)).quantity -
          availabilityForQuantity(a.sku, stockOf(a.sku)).quantity,
      );
    default:
      /**
       * Priced products first — user's decision, 2026-10-24.
       *
       * MEASURED: 1,159 of the 3,204 visible products carry a published
       * price, so a category's first screen showed 4–7 priced cards out of
       * 18 and the rest read „ფასის დაზუსტება" (14 of 18 in საძინებელი). A
       * shop whose front screen is mostly "price to be confirmed" reads as
       * unfinished, and the catalogue order had nothing to say about it
       * either way.
       *
       * NOTHING IS HIDDEN and no price is invented: the unpriced products
       * keep their place below, in exactly the order they had, and each card
       * still says its own truth. As the owner fills prices in, this sort
       * quietly stops doing anything.
       *
       * A stable partition rather than a comparator, because a sort that
       * returned 0 for every pair within a group would be free to reorder
       * them on a different engine.
       */
      const priced: T[] = [];
      const rest: T[] = [];
      for (const item of copy) (priceOf(item.sku) === null ? rest : priced).push(item);
      return [...priced, ...rest];
  }
}

/**
 * The colour chips a listing offers.
 *
 * Grouped by FAMILY, not by spelling. The catalogue holds 153 different
 * colour names — „მუქი ლურჯი", „საქსონური ლურჯი", „ინდიგო" — and a filter
 * with sixty chips, each finding four products, answers nobody's question.
 * Counted per product, so a two-tone piece is not counted twice in one chip.
 */
export function colorsIn(items: CardProduct[]) {
  const map = new Map<string, { name: string; hex: string; count: number }>();
  for (const p of items) {
    const seen = new Set<string>();
    for (const c of p.colors) {
      const key = colourFamily(c.name) ?? c.name;
      if (seen.has(key)) continue;
      seen.add(key);
      const hit = map.get(key);
      if (hit) hit.count += 1;
      else map.set(key, { name: key, hex: COLOUR_FAMILIES[key] ?? c.hex, count: 1 });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/**
 * The sizes present, in size order, with a product count each.
 *
 * Only the ones `sizeValue` recognises: of the 886 visible products that carry
 * a size, 588 say something tickable and 298 say „M", „Double", „36-38" or a
 * table's three millimetre dimensions. Counted per product, and listed small
 * to large rather than commonest-first — see the note on `compareSizes`.
 */
export function sizesIn(items: CardProduct[], sizeOf: SizeLookup = NO_SIZES) {
  const map = new Map<string, number>();
  for (const p of items) {
    const v = sizeValue(sizeOf(p.sku));
    if (v) map.set(v, (map.get(v) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => compareSizes(a.value, b.value));
}

export function priceBucketsIn(items: CardProduct[], priceOf: PriceLookup = NO_PRICES) {
  return PRICE_BUCKETS.map((b) => ({
    ...b,
    count: items.filter((p) => {
      const v = priceOf(p.sku);
      return v !== null && v >= b.min && v < b.max;
    }).length,
  })).filter((b) => b.count > 0);
}

/**
 * How many products are in each availability state.
 *
 * These are the numbers printed on the filter checkboxes, so they have to come
 * from the same source as the cards they sit next to.
 */
export function availabilityCounts(
  items: CardProduct[],
  stockOf: StockLookup = NO_STOCK,
) {
  const c = new Map<AvailabilityState, number>();
  for (const p of items) {
    const s = stateOf(p.sku, stockOf);
    c.set(s, (c.get(s) ?? 0) + 1);
  }
  return c;
}

// --------------------------------------------------------------------- search
export function searchProducts<T extends CardProduct>(items: T[], query: string, limit = 60): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/);
  return items.map((p) => {
    const hay = [p.name, p.sku, p.subtitle, ...p.features, ...p.colors.map((c) => c.name)]
      .join(" ")
      .toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (!hay.includes(t)) return { p, score: -1 };
      score += p.name.toLowerCase().startsWith(t) ? 5 : p.name.toLowerCase().includes(t) ? 3 : 1;
    }
    return { p, score };
  })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.p);
}

/**
 * Category and subcategory matches for the search box.
 *
 * Takes the tree rather than reading the compiled one (0031): this runs in the
 * search overlay, a client component, and the categories the owner manages in
 * the panel reach it through `useCategoryTree()`.
 */
export function searchCategories(tree: Category[], query: string, limit = 6) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: { label: string; href: string; parent: string }[] = [];
  for (const c of tree) {
    if (c.label.toLowerCase().includes(q)) {
      hits.push({ label: c.label, href: `/products/${c.slug}`, parent: "" });
    }
    for (const s of c.subcategories) {
      if (s.label.toLowerCase().includes(q)) {
        hits.push({ label: s.label, href: `/products/${c.slug}/${s.slug}`, parent: c.label });
      }
    }
  }
  return hits.slice(0, limit);
}
