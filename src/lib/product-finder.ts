import { COLOUR_FAMILIES, colourFamily } from "@/lib/colour-names";

/**
 * FINDING A PRODUCT TO CORRECT — the owner's request of 2026-11-13.
 *
 * The screen was a search box and nothing else, with a comment explaining why:
 * „a list of 4,355 is not a screen anybody uses". The owner's answer is that
 * they do not always know what to type — they want to come in, pick a
 * category, tick a colour and look at what is there, the way the live site
 * lets a customer. So the list is now always on screen, and these are the
 * filters in front of it.
 *
 * Pure and client-safe on purpose: the panel is a client component and the
 * filtering happens on the server, so both have to agree about what „ticked"
 * means. One module, one answer, and `tests/product-finder.test.ts` fails when
 * they drift.
 *
 * WHAT IT FILTERS ON, and why each one is not simply a SQL `where`:
 *
 *   · the TEXT is matched against name, subtitle, description AND sku, with
 *     the hand corrections already applied — a product whose name was fixed in
 *     the panel must be findable by its new name, and `admin_overrides` is
 *     JSON that no `ilike` reaches;
 *   · the SIZE likewise lives in `products.size` OR in a correction on top of
 *     it. `sizedProducts()` already documents this: a SQL filter on the base
 *     column hides exactly the products somebody has already worked on;
 *   · the CATEGORY is the EFFECTIVE one (0031) — where the owner put the
 *     product, not where the spreadsheet filed it;
 *   · the COLOUR is matched by FAMILY, not by name. „მუქი ლურჯი",
 *     „საქსონური ლურჯი" and „ინდიგო" are three names and one question; this is
 *     the same `colourFamily` the storefront filter uses, so the panel finds
 *     what a customer would find.
 */

export type FinderRow = {
  sku: string;
  barcode?: string | null;
  artic?: string | null;
  grouping_code?: string | null;
  variantGroup?: string | null;
  productId?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  active?: boolean;
  /** with corrections applied */
  name: string;
  /** with corrections applied; "" when the product has no size */
  size: string;
  /** the colour names known for this product — curated rows and its own word */
  colours: string[];
  /** the EFFECTIVE category slug (0031), or "" when it has none */
  category: string;
  /** the EFFECTIVE subcategory slugs */
  subs: string[];
  visible: boolean;
  /** true when any field carries a hand correction, so the list can say so */
  corrected: boolean;
  /** name + subtitle + sku (+ a corrected description), folded for matching */
  haystack: string;
  /**
   * The DATABASE matched this product's description against the current query.
   *
   * 🔴 WHY THIS IS NOT JUST ANOTHER FIELD IN THE HAYSTACK. Descriptions
   * average ~480 bytes across 4,355 products: carrying them into this process
   * would be ~2.1 MB read from Supabase, in another region, on every click of
   * every filter chip. So the description half of 4.1 is answered by one
   * `select=sku` query with an `ilike`, and the answer arrives as this flag.
   * A description CORRECTED by hand is already in the haystack, because the
   * correction travels in `admin_overrides`, which this screen reads anyway.
   */
  textHit: boolean;
};

export const FINDER_SORTS = ["created-desc", "created-asc", "updated-desc", "updated-asc"] as const;
export type FinderSort = typeof FINDER_SORTS[number];

export type FinderFilter = {
  /** 4.1 — product name or description (and SKU, which nobody wants to lose) */
  q: string;
  /** 4.2 */
  category: string;
  /** 4.3 */
  sub: string;
  /** 4.4 — several at once */
  sizes: string[];
  /** 4.5 — several at once, by family */
  colours: string[];
  visibility?: "visible" | "hidden";
  correction?: "corrected" | "original";
  sort?: FinderSort;
  page: number;
};

export const EMPTY_FINDER: FinderFilter = {
  q: "", category: "", sub: "", sizes: [], colours: [], page: 1,
};

/**
 * 60 rows a page.
 *
 * The owner asked to see „the whole list" and that is what the total says, but
 * a single page of 4,355 `<li>`s is three megabytes of HTML on a screen whose
 * purpose is to click one of them. Sixty is about two screens of scrolling,
 * and the filters above it are what actually shorten the hunt.
 */
export const FINDER_PER_PAGE = 60;

/** Trimmed, collapsed and folded — one spelling of „one size" for matching. */
export function foldSize(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

const fold = (s: string) => s.toLocaleLowerCase("ka-GE");

export function parseFinderFilter(params: URLSearchParams): FinderFilter {
  const page = Math.floor(Number(params.get("page"))) || 1;
  const visibility = params.get("visibility");
  const correction = params.get("correction");
  const sort = FINDER_SORTS.find(value => value === params.get("sort"));
  return {
    q: (params.get("q") ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
    category: (params.get("cat") ?? "").trim().slice(0, 60),
    sub: (params.get("sub") ?? "").trim().slice(0, 60),
    // `getAll` so „several sizes" is a list rather than a comma-joined string
    // that breaks on the first size containing a comma
    sizes: params.getAll("size").map(foldSize).filter(Boolean).slice(0, 25),
    colours: params.getAll("colour").map((c) => c.trim()).filter(Boolean).slice(0, 15),
    ...(visibility === "visible" || visibility === "hidden" ? { visibility } : {}),
    ...(correction === "corrected" || correction === "original" ? { correction } : {}),
    ...(sort ? { sort } : {}),
    page: Math.max(1, Math.min(page, 500)),
  };
}

/** What the panel puts back in the URL — empty values are left out. */
export function finderParams(f: FinderFilter): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.category) p.set("cat", f.category);
  if (f.sub) p.set("sub", f.sub);
  for (const s of f.sizes) p.append("size", s);
  for (const c of f.colours) p.append("colour", c);
  if (f.visibility) p.set("visibility", f.visibility);
  if (f.correction) p.set("correction", f.correction);
  if (f.sort) p.set("sort", f.sort);
  if (f.page > 1) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/**
 * Whether the description query is worth sending.
 *
 * One letter would match most of the catalogue and cost a full-table `ilike`
 * to learn nothing; the name/subtitle/sku half of the filter answers it in
 * memory either way.
 */
export const TEXT_MIN = 2;
export function wantsDescriptionSearch(q: string): boolean {
  return q.trim().length >= TEXT_MIN;
}

export function finderIsEmpty(f: FinderFilter): boolean {
  return !f.q && !f.category && !f.sub && f.sizes.length === 0 && f.colours.length === 0 && !f.visibility && !f.correction && !f.sort;
}

/** The colour families a product belongs to, from every name it carries. */
export function familiesOf(row: Pick<FinderRow, "colours">): string[] {
  const out = new Set<string>();
  for (const name of row.colours) {
    const family = colourFamily(name);
    if (family) out.add(family);
  }
  return [...out];
}

/**
 * One predicate per dimension, so the facets below can apply all of them
 * EXCEPT their own and still be the same rule the list uses.
 */
const MATCH = {
  visibility: (r: FinderRow, f: FinderFilter) => !f.visibility || r.visible === (f.visibility === "visible"),
  correction: (r: FinderRow, f: FinderFilter) => !f.correction || r.corrected === (f.correction === "corrected"),
  q: (r: FinderRow, f: FinderFilter) =>
    !f.q || r.textHit || r.haystack.includes(fold(f.q)) || [r.barcode,r.artic,r.grouping_code].some(code=>code?.includes(f.q)),
  category: (r: FinderRow, f: FinderFilter) => !f.category || r.category === f.category,
  sub: (r: FinderRow, f: FinderFilter) => !f.sub || r.subs.includes(f.sub),
  size: (r: FinderRow, f: FinderFilter) =>
    f.sizes.length === 0 || (r.size !== "" && f.sizes.includes(r.size)),
  colour: (r: FinderRow, f: FinderFilter) => {
    if (f.colours.length === 0) return true;
    const families = familiesOf(r);
    return f.colours.some((c) => families.includes(c));
  },
} as const;

type Dimension = keyof typeof MATCH;

function matches(r: FinderRow, f: FinderFilter, except?: Dimension): boolean {
  for (const key of Object.keys(MATCH) as Dimension[]) {
    if (key !== except && !MATCH[key](r, f)) return false;
  }
  return true;
}

export function applyFinderFilter(rows: FinderRow[], f: FinderFilter): FinderRow[] {
  return rows.filter((r) => matches(r, f));
}

/** Sort the full filtered result before paging. Unknown dates stay last in both directions. */
export function sortFinderRows(rows: FinderRow[], sort?: FinderSort): FinderRow[] {
  if (!sort) return rows;
  const field = sort.startsWith("created") ? "createdAt" : "updatedAt";
  const direction = sort.endsWith("asc") ? 1 : -1;
  return rows.map(row => ({ row, time: Date.parse(row[field] ?? "") })).sort((a,b) => {
    const aValid = Number.isFinite(a.time), bValid = Number.isFinite(b.time);
    if (aValid !== bValid) return aValid ? -1 : 1;
    if (aValid && bValid && a.time !== b.time) return direction * (a.time - b.time);
    // Stable, unique legacy key keeps equal timestamps deterministic across pages.
    return a.row.sku < b.row.sku ? -1 : a.row.sku > b.row.sku ? 1 : 0;
  }).map(entry => entry.row);
}

export type Facet = { value: string; label: string; count: number };

export type FinderFacets = {
  categories: Facet[];
  /** only the chosen category's own subcategories — 56 in one list is not a filter */
  subs: Facet[];
  sizes: Facet[];
  colours: (Facet & { hex: string })[];
};

/**
 * The options to offer, counted over the rows the OTHER filters leave.
 *
 * Each dimension excludes itself. Two things follow, and both are deliberate:
 * ticking one size does not make the other sizes disappear, and no chip is
 * ever offered that would find nothing. The storefront counts its facets over
 * the unfiltered source instead — different screen, different job: there the
 * counts are information for a shopper, here they are a route to one product.
 */
export function finderFacets(
  rows: FinderRow[],
  f: FinderFilter,
  labels: { categories: Map<string, string>; subs: Map<string, { label: string; parent: string }> },
): FinderFacets {
  const tally = (
    dimension: Dimension,
    valuesOf: (r: FinderRow) => string[],
  ): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (!matches(r, f, dimension)) continue;
      for (const v of valuesOf(r)) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return counts;
  };

  const categories = tally("category", (r) => (r.category ? [r.category] : []));
  const subs = tally("sub", (r) => r.subs);
  const sizes = tally("size", (r) => (r.size ? [r.size] : []));
  const colours = tally("colour", (r) => familiesOf(r));

  const byCount = (a: Facet, b: Facet) =>
    b.count - a.count || a.label.localeCompare(b.label, "ka");

  return {
    categories: [...categories]
      .map(([value, count]) => ({
        value, count, label: labels.categories.get(value) ?? value,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, "ka")),
    subs: [...subs]
      .filter(([value]) => {
        const row = labels.subs.get(value);
        // a subcategory of another category would be a filter that finds the
        // product in a place it is not
        return row && (!f.category || row.parent === f.category);
      })
      .map(([value, count]) => ({
        value, count, label: labels.subs.get(value)?.label ?? value,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, "ka")),
    sizes: [...sizes]
      .map(([value, count]) => ({ value, count, label: value }))
      .sort(byCount),
    colours: [...colours]
      .map(([value, count]) => ({
        value, count, label: value, hex: COLOUR_FAMILIES[value] ?? "#cccccc",
      }))
      .sort(byCount),
  };
}

export function finderPage<T>(rows: T[], page: number): T[] {
  const from = (Math.max(1, page) - 1) * FINDER_PER_PAGE;
  return rows.slice(from, from + FINDER_PER_PAGE);
}

export function finderPages(total: number): number {
  return Math.max(1, Math.ceil(total / FINDER_PER_PAGE));
}

/** Group only filtered variants, never infer a family from names or Artic. The
 * input is already sorted, so each family's first matching variant determines
 * its position. Every matching variant is retained. */
export function finderFamilies(rows:FinderRow[]):{key:string;members:FinderRow[]}[]{
 const groups=new Map<string,{key:string;members:FinderRow[]}>();
 for(const row of rows){const group=row.variantGroup?.trim();const key=group?"group:"+group:"sku:"+row.sku;const existing=groups.get(key);if(existing)existing.members.push(row);else groups.set(key,{key,members:[row]});}
 return [...groups.values()];
}
