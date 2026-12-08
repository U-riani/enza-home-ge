import "server-only";
import type { CardProduct, Product } from "@/data/product-shape";
import { forListing, getCatalogue, getProductsIn, searchResolved } from "@/lib/catalogue";
import {
  applyFacets, availabilityCounts, colorsIn, EMPTY_FACETS, PRICE_BUCKETS,
  priceBucketsIn, sizesIn, sortProducts,
  type Facets, type PriceLookup, type SizeLookup, type SortKey, type StockLookup,
} from "@/lib/catalog";
import { AVAILABILITY_FILTERS, type AvailabilityState } from "@/lib/availability";
import { variantCards, variantFactsOf } from "@/lib/variants";
import { liveQuantity } from "@/lib/commerce";
import { liveStockFor } from "@/lib/stock-seed";
import { primePricing, priceFor } from "@/lib/pricing";
import { hasPrice } from "@/lib/pricing-types";
import { sizeValue } from "@/lib/size-filter";

/**
 * One page of a listing, assembled on the server.
 *
 * The listing used to receive every product in the category and do the
 * filtering, sorting and paging in the browser. That meant `/products` shipped
 * all 3,204 products — 2.4 MB — so a visitor downloaded the entire catalogue to
 * look at eighteen cards. The same work happens here now, and only the page
 * being looked at crosses the wire.
 *
 * Prices come from the published pricing version, exactly as everywhere else:
 * an unpriced product is never bucketed, never sorted by price, and never
 * acquires a figure on its way through here.
 */

export const PER_PAGE = 18;

export type ListingSource =
  | { kind: "category"; category?: string; sub?: string }
  | { kind: "search"; q: string }
  | { kind: "outlet" };

export type FacetData = {
  prices: { value: string; label: string; count: number }[];
  colors: { name: string; hex: string; count: number }[];
  /** canonical values only — `lib/size-filter.ts` says which strings qualify */
  sizes: { value: string; count: number }[];
  availability: { value: AvailabilityState; count: number }[];
};

export type ListingPage = {
  items: CardProduct[];
  /** products matching the applied filters, across all pages */
  total: number;
  /** 1-based */
  page: number;
  perPage: number;
  /**
   * Counts for the filter controls, taken over the unfiltered source — ticking
   * a colour does not renumber the other colours, which is how the listing has
   * always behaved.
   */
  facets: FacetData;
  /** set when a Latin query was answered by its Georgian spelling */
  resolvedQuery?: string;
  /** the total is a ceiling, not a count — see `SEARCH_LIMIT` */
  more?: boolean;
};

export type ListingQuery = {
  facets?: Facets;
  sort?: SortKey;
  page?: number;
};

/**
 * The spelling that actually answered a search.
 *
 * `load()` returns products, and the page needs to tell the visitor when
 * „divani" was answered in Georgian. Set per call, read immediately after.
 */
let searchedAs: string | null = null;

/**
 * The cap a search stops at, and whether the last one reached it.
 *
 * A brand search is the first query that regularly does: „ENZA" matches 1,291
 * products and the reader returns 200 of them. Reporting that as „ნაპოვნია
 * 200 პროდუქტი" states a total that is simply not true, so the page is told
 * when the number it is about to print is a ceiling rather than a count.
 */
export const SEARCH_LIMIT = 200;
let hitLimit = false;

async function load(source: ListingSource): Promise<Product[]> {
  searchedAs = null;
  hitLimit = false;
  switch (source.kind) {
    case "category":
      return getProductsIn(source.category, source.sub);
    case "search": {
      const resolved = await searchResolved(source.q, SEARCH_LIMIT);
      hitLimit = resolved.products.length >= SEARCH_LIMIT;
      // remembered so the page can say which spelling answered
      searchedAs = resolved.query;
      return resolved.products;
    }
    case "outlet":
      // selecting on price means the catalogue, not a SQL filter; see the note
      // on this page's cost in outlet/page.tsx
      return (await getCatalogue()).filter((p) => {
        const r = priceFor(p.sku);
        return hasPrice(r) && r.oldPrice !== null && r.oldPrice > r.price;
      });
  }
}

export async function queryListing(
  source: ListingSource,
  { facets = EMPTY_FACETS, sort = "default", page = 1 }: ListingQuery = {},
): Promise<ListingPage> {
  await primePricing();
  const priceOf: PriceLookup = (sku) => {
    const r = priceFor(sku);
    return hasPrice(r) ? r.price : null;
  };

  const all = await load(source);
  const resolvedQuery = searchedAs;
  const capped = hitLimit;

  // §12, §17: the filter counts, the filter itself and the stock sort all read
  // the ERP's figure. They used to read the Excel snapshot while the cards
  // beside them read live stock, so the listing offered "მარაგშია (116)" over
  // a shelf the ERP put at 794 — and a product the card called empty could sit
  // inside the in-stock filter.
  const live = await liveStockFor(all.map((p) => p.sku));
  const stockOf: StockLookup = (sku) => liveQuantity(live[sku]);

  /**
   * The size the product page shows, resolved here and nowhere else.
   *
   * 🔴 `sizeName`, NOT `dimensions.size`. The dimension box is filled from
   * `product_attributes`, which `assemble` reads in full only when
   * `want.attrs` — the build, never a listing request. A facet built on it
   * counted 601 products on the prerendered page and 555 in the API that
   * answers every filter click, so „90x190 (17)" returned 3 cards.
   * `sizeName` is resolved on both paths and is therefore one answer.
   */
  const sizes = new Map(all.map((p) => [p.sku, p.sizeName ?? null] as const));
  const sizeOf: SizeLookup = (sku) => sizes.get(sku) ?? null;

  /**
   * The facet counts are PRODUCT counts, while the total below is a CARD
   * count, so a colour can read „348" over a listing that draws fewer cards.
   * Deliberate: the count answers „how much of this colour does the shop
   * have", and recomputing it per value over the collapsed set would mean one
   * collapse pass per chip. The gap is only as large as the grouping — 56
   * products on 2026-11-14 — and it never hides anything, because the chip
   * still finds every family that has a member in that colour.
   */
  const avail = availabilityCounts(all, stockOf);
  const facetData: FacetData = {
    prices: priceBucketsIn(all, priceOf).map((b) => ({
      value: b.value,
      label: b.label,
      count: b.count,
    })),
    colors: colorsIn(all),
    sizes: sizesIn(all, sizeOf),
    availability: [...avail.entries()].map(([value, count]) => ({ value, count })),
  };

  /**
   * ONE CARD PER ITEM (owner's request, 2026-11-14).
   *
   * 🔴 AFTER THE FILTER, NEVER BEFORE. Collapsing first would pick one member
   * to represent the family and then test THAT member against the filter — so
   * ticking „ლურჯი" would lose a family whose card happens to be the cream
   * one, even though it has a blue size. Filtering first and collapsing the
   * survivors means the card shown is one that actually matches.
   *
   * The card is the cheapest priced member, so the price on the card is the
   * price on the page it opens, and a customer who wants a bigger size finds
   * it with the picker rather than on a second card.
   *
   * `variantCards` keeps every product the pickers cannot single out as its
   * own card, so nothing is hidden — see the invariant in `lib/variants.ts`.
   */
  const matching = sortProducts(
    variantCards(
      applyFacets(all, facets, priceOf, stockOf, sizeOf),
      variantFactsOf,
      (a, b) => {
        const pa = priceOf(a.sku), pb = priceOf(b.sku);
        if ((pa === null) !== (pb === null)) return pa === null ? 1 : -1;
        return (pa ?? 0) - (pb ?? 0) || a.sku.localeCompare(b.sku);
      },
    ),
    sort, priceOf, stockOf,
  );
  const safePage = Math.max(1, Math.min(page, Math.ceil(matching.length / PER_PAGE) || 1));
  const from = (safePage - 1) * PER_PAGE;

  return {
    items: forListing(matching.slice(from, from + PER_PAGE)),
    total: matching.length,
    // only when nothing was filtered out: a facet that narrows the 200 makes
    // the number exact again, and "+" would then be a lie in the other direction
    ...(capped && matching.length === all.length ? { more: true } : {}),
    page: safePage,
    perPage: PER_PAGE,
    facets: facetData,
    // null, or the Georgian spelling that answered a Latin query
    ...(resolvedQuery && source.kind === "search" && resolvedQuery !== source.q
      ? { resolvedQuery }
      : {}),
  };
}

/** Reads a listing query out of URL parameters, ignoring anything unexpected. */
export function listingQueryFromParams(params: URLSearchParams): ListingQuery {
  const prices = new Set(PRICE_BUCKETS.map((b) => b.value));
  // taken from the list the filter UI renders, not written out again: this was
  // a hand-kept copy and it had already fallen behind — `out-of-stock` was
  // missing, so ticking that box would have been silently ignored the moment
  // live stock made the state appear
  const states: AvailabilityState[] = AVAILABILITY_FILTERS.map((f) => f.value);
  const sorts: SortKey[] = ["default", "price", "-price", "newcomers", "stock"];
  const sort = params.get("sort") as SortKey | null;

  return {
    facets: {
      price: params.getAll("price").filter((v) => prices.has(v)),
      color: params.getAll("color"),
      /**
       * Normalised where it can be, KEPT where it cannot.
       *
       * Normalising means a hand-typed „090x190" selects the same products as
       * the „90x190" chip. Keeping the rest matters just as much: dropping an
       * unrecognised value would leave `size: []`, and `?size=XL` would then
       * answer with the WHOLE category — the customer asked to narrow and got
       * the opposite, which reads as a broken filter. Unmatched here means an
       * empty listing, the same way an unknown `color` already behaves.
       */
      size: params
        .getAll("size")
        .map((v) => sizeValue(v) ?? v.trim())
        .filter((v) => v.length > 0),
      availability: params
        .getAll("avail")
        .filter((v): v is AvailabilityState => states.includes(v as AvailabilityState)),
    },
    sort: sort && sorts.includes(sort) ? sort : "default",
    page: Math.max(1, Number(params.get("page")) || 1),
  };
}

/** Reads the source out of URL parameters. */
export function listingSourceFromParams(params: URLSearchParams): ListingSource {
  if (params.get("outlet") === "1") return { kind: "outlet" };
  const q = params.get("q");
  if (q) return { kind: "search", q };
  return {
    kind: "category",
    category: params.get("category") ?? undefined,
    sub: params.get("sub") ?? undefined,
  };
}
