/**
 * Pricing data model.
 *
 * Kept in its own module so both the browser (parsing and preview) and the
 * server (validation and publishing) can import it without pulling in either
 * the blob client or the catalogue.
 *
 * `price` is the customer-facing figure. `oldPrice` is the struck-through
 * "was" figure and is null when the product is not on promotion — the
 * percentage shown on the site is derived from the two, never imported and
 * never invented.
 */
export type PriceRecord = {
  sku: string;
  price: number;
  oldPrice: number | null;
  currency: "GEL";
  /** the row the figure came from, for tracing a number back to a file */
  sourceRow?: number;
};

export const CURRENCY: PriceRecord["currency"] = "GEL";

/**
 * Why a product does or does not carry a customer-facing figure.
 *
 * Only PUBLISHED_PRICE may ever produce a number on the storefront. The other
 * two both render as „ფასის დაზუსტება" and behave identically to the
 * customer; they are kept apart so the admin and the migration reports can
 * tell "we have a legacy figure we refuse to trust" from "we have nothing".
 */
export type PriceStatus = "PUBLISHED_PRICE" | "UNPUBLISHED_PRICE" | "MISSING_PRICE";

/**
 * The only shape the storefront may read.
 *
 * `price` is null unless an official Georgian pricing version has been
 * published for this SKU. There is deliberately no fallback: the figures in
 * `src/data/products.ts` were converted from the Turkish site at an indicative
 * rate, were never confirmed by the owner, and must not reach a customer.
 */
export type ResolvedPrice = {
  price: number | null;
  oldPrice: number | null;
  currency: PriceRecord["currency"];
  /** true only when the figure comes from a published pricing version */
  published: boolean;
  status: PriceStatus;
};

/** Narrows a resolved price to one that carries a real number. */
export function hasPrice(
  p: Pick<ResolvedPrice, "price" | "published">,
): p is ResolvedPrice & { price: number } {
  return p.published && typeof p.price === "number";
}

/** Shown wherever a product has no published official Georgian price. */
export const PRICE_UNKNOWN_LABEL = "ფასის დაზუსტება";

/** CTA when a confirmed price backs a normal order. */
export const CTA_ORDER = "შეკვეთა";

/** CTA when the price is unknown: an enquiry, never a priced checkout. */
export const CTA_ENQUIRY = "შეკვეთის გაფორმება";

/** CTA when the product cannot currently be ordered at all. */
export const CTA_UNAVAILABLE = "ამჟამად მიუწვდომელია";

/** @deprecated superseded by PRICE_UNKNOWN_LABEL */
export const UNPRICED_LABEL = PRICE_UNKNOWN_LABEL;
