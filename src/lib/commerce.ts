import {
  availabilityFor, availabilityForQuantity,
  type Availability, type AvailabilityState,
} from "@/lib/availability";
import { discountPercent, instalment } from "@/lib/format";
import {
  hasPrice,
  PRICE_UNKNOWN_LABEL,
  CTA_ORDER,
  CTA_ENQUIRY,
  CTA_UNAVAILABLE,
  type PriceStatus,
  type ResolvedPrice,
} from "@/lib/pricing-types";

/**
 * The one place that decides what a customer may see and do for a product.
 *
 * Price knowledge and stock are two independent axes and must never be
 * collapsed:
 *
 *   - not in Georgia  does NOT mean  price unknown
 *   - price unknown   does NOT mean  the product does not exist
 *   - no stock row    means UNKNOWN, never zero
 *
 * A product with an official Georgian price is orderable at that price even
 * with nothing on hand, because MTS/MTO says it can be brought in. A product
 * without an official price is never purchasable at any stock level; it routes
 * to the enquiry flow instead. Every customer-facing surface — card, detail,
 * buy box, search, rails, listing, campaigns, outlet, cart, enquiry modal —
 * reads this resolver so none of them can drift.
 */

export type CtaKind = "order" | "enquiry" | "unavailable";

export type CommercialState = {
  sku: string;

  // ---- price axis
  price: number | null;
  oldPrice: number | null;
  currency: ResolvedPrice["currency"];
  priceKnown: boolean;
  priceStatus: PriceStatus;
  /** text to render in place of a figure; null when a figure is shown */
  priceLabel: string | null;
  discount: number | null;
  /** monthly instalment, only when a real price backs it */
  instalment: number | null;

  // ---- stock / orderability axis
  availability: Availability;
  stockState: AvailabilityState;
  quantity: number;
  arrivalNote: string | null;
  orderable: boolean;

  // ---- resolved action
  cta: CtaKind;
  ctaLabel: string;
  /**
   * Only a product with a confirmed price AND stock the checkout will accept
   * may enter the priced basket.
   *
   * An empty shelf is deliberately excluded. `check_cart_availability` and
   * `place_order` refuse a line whose product has a stock row with not enough
   * in it, so offering "add to basket" there would invite an order the last
   * step then rejects — which is what 405 priced products did on 2026-10-21,
   * the day the nightly sync started zeroing shelves. §29 is explicit about
   * the alternative: an out-of-stock product is not a normal website order, it
   * is a Special Order Request, and the buy box's own button already opens it.
   */
  cartEligible: boolean;
};

/** Pure combiner, so both the server and the client resolve identically. */
export function resolveCommercialState(
  sku: string,
  price: ResolvedPrice,
  availability: Availability,
): CommercialState {
  const priced = hasPrice(price);
  const orderable = availability.canOrder;

  let cta: CtaKind;
  if (!priced) {
    // §13–15: price unknown at ANY stock state routes to the enquiry flow
    cta = "enquiry";
  } else if (orderable) {
    cta = "order";
  } else {
    cta = "unavailable";
  }

  return {
    sku,
    price: priced ? price.price : null,
    oldPrice: priced ? price.oldPrice : null,
    currency: price.currency,
    priceKnown: priced,
    priceStatus: price.status,
    priceLabel: priced ? null : PRICE_UNKNOWN_LABEL,
    discount: priced ? discountPercent(price.price, price.oldPrice) : null,
    instalment: priced ? instalment(price.price) : null,
    availability,
    stockState: availability.state,
    quantity: availability.quantity,
    arrivalNote: availability.note ?? null,
    orderable,
    cta,
    ctaLabel:
      cta === "order" ? CTA_ORDER : cta === "enquiry" ? CTA_ENQUIRY : CTA_UNAVAILABLE,
    cartEligible: priced && orderable && !availability.knownEmpty,
  };
}

/**
 * What a live stock row contributes as a quantity.
 *
 * `has_data: false` becomes `null`, NOT zero: the live source simply has no
 * row for that SKU, and 1,983 products are in that position. This is the one
 * place that reading is made, because the server page and the client hook both
 * need it and two copies of it would be two chances to turn "unknown" into
 * "none" (§12).
 */
export function liveQuantity(
  live: { available: number | null; has_data: boolean } | null | undefined,
): number | null {
  if (!live || !live.has_data) return null;
  return live.available ?? 0;
}

/** Server/RSC entry point. `primePricing()` must have been awaited. */
export function commercialStateFor(sku: string, price: ResolvedPrice): CommercialState {
  return resolveCommercialState(sku, price, availabilityFor(sku));
}

/**
 * The same, against a live figure the server has already read (§12, §17).
 *
 * `null` leaves the snapshot's answer in place, exactly as it does in the
 * client hook — so the prerendered page and the browser resolve one state.
 */
export function commercialStateForQuantity(
  sku: string,
  price: ResolvedPrice,
  quantity: number | null,
): CommercialState {
  return resolveCommercialState(sku, price, availabilityForQuantity(sku, quantity));
}
