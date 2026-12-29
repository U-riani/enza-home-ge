/**
 * The shape of a product, and the one helper that rewrites a CDN path.
 *
 * Separate from `products.ts` because that file holds the compiled catalogue —
 * 1.3 MB of data. A client component that imported a type or `productImage()`
 * from there pulled the whole catalogue into the browser bundle, which is
 * exactly what moving the catalogue into Supabase was meant to stop. Nothing in
 * this file is data, so importing it costs nothing.
 */

export type ProductColor = { name: string; hex: string };

/** Measurements exactly as published — never inferred. */
export type Dimensions = {
  height?: string;
  width?: string;
  depth?: string;
  weight?: string;
  legHeight?: string;
  seatSize?: string;
  packageSize?: string;
  size?: string;
  extra?: [string, string][];
};

export type Product = {
  id: string;
  sku: string;
  name: string;
  subtitle: string;
  features: string[];
  description: string;
  price: number;
  oldPrice: number | null;
  badge: string;
  isNew: boolean;
  isFeatured: boolean;
  /** Base CDN paths; `productImage()` appends the crop the layout needs. */
  images: string[];
  video: string | null;
  colors: ProductColor[];
  dimensions: Dimensions;
  specs: [string, string][];
  category: string;
  subcategories: string[];
  /**
   * Which products are this one in another size (§ item 5).
   *
   * Optional because the compiled catalogue in `products.ts` predates it and
   * because the honest default is "unknown": sizes are separate products here
   * and nothing in either data source says which ones belong together, so the
   * key is set by hand in the admin screen and is null on almost everything.
   */
  variantGroup?: string | null;
  /**
   * The product's OWN colour word, as the catalogue spells it.
   *
   * 🔴 NOT `colors[0]`, and the difference is not cosmetic. `colors` holds the
   * curated swatch rows, which in this catalogue are fabric groups shared
   * between products: the seven „enric" tv-chairs carry only three distinct
   * first swatches between them, while their own colour words — კრემისფერი,
   * ვიზონი, ლურჯი, ნაცრისფერი, ნარინჯისფერი, ყავისფერი, მწვანე — are seven
   * distinct values. The variant picker is built on this field, so a family
   * split by colour can actually be walked; built on `colors[0]` it saw two
   * products as the same chip and left them as separate cards.
   */
  colourName?: string | null;
  /**
   * Shared size for the filter and variant picker. Configured variant sizes
   * and manual corrections win; otherwise the published measurement wins.
   *
   * 🔴 IT EXISTS BECAUSE `dimensions.size` IS NOT THE SAME ON EVERY PATH, and
   * that cost us a filter that lied. `dimensions` is filled from
   * `product_attributes`, which `assemble` reads only when `want.attrs` — the
   * build, never a listing request. A facet built on it counted 601 products
   * on the prerendered page and 555 in the API that answers every filter
   * click, so „90x190 (17)" returned 3 cards. Measured 2026-12-03.
   *
   * `assemble` now resolves this field on BOTH paths (the listing read takes
   * the 84 „ზომა" rows and nothing else), so the chip, the filtered result
   * and the size printed on the product page are one answer.
   */
  sizeName?: string | null;
};

/**
 * What a product card, a rail or a listing actually draws.
 *
 * A listing page hands its products to a client component so the browser can
 * filter, sort and facet them without a round trip — which means every field
 * of every product is serialised into the page. At 3,204 products the three
 * fields below are over a megabyte of payload that no card reads, so the
 * listing is given this narrower type instead and the compiler, not a comment,
 * keeps it that way. `forListing()` in `@/lib/catalogue` produces it.
 */
/**
 * What a card needs — and deliberately NOT a price.
 *
 * `Product.price` is the catalogue's legacy, unconfirmed figure. It is zeroed
 * in the database and only `legacyCataloguePrice()` may read it, because the
 * customer-facing price comes from the published list through
 * `PricingProvider`. Until this Omit existed, `/api/listing` shipped
 * `price: 0` on every card: nothing rendered it, but any future line of code
 * that reached for it would have printed 0 ₾ as a real price.
 */
export type CardProduct = Omit<
  Product,
  "description" | "specs" | "dimensions" | "price" | "oldPrice" | "variantGroup"
>;


/**
 * The rendition suffix exists ONLY on the Akinon product CDNs.
 *
 * 🔴 Appending it to anything else produces a URL that does not exist. That
 * became real the day the owner could upload a product photograph: a file in
 * our blob store is one object at one address, and `…-Ab12_size1684x950.webp`
 * is a 404 — which would have shown up not on the page (the page uses the
 * loader, which already leaves unknown hosts alone) but in the og:image and
 * the JSON-LD, where a broken picture is invisible to us and visible to
 * everyone the link is shared with.
 *
 * `/cms/` is excluded for the same reason it is excluded in the loader: the
 * editorial images have no renditions, and asking for one serves the full
 * original.
 */
function hasRenditions(src: string) {
  return src.includes("akinoncloud.com") && !src.includes("/cms/");
}

export function productImage(src: string | undefined, crop: "card" | "full" = "card") {
  if (!src) return "";
  if (!hasRenditions(src)) return src;
  const suffix = crop === "card" ? "_size738x500" : "_size1684x950";
  return src.replace(/(\.\w+)$/, `${suffix}$1`);
}
