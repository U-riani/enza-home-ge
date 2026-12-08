"use client";

import { createContext, useCallback, useContext, useMemo } from "react";
import { CURRENCY, type ResolvedPrice } from "@/lib/pricing-types";
import { availabilityFor, availabilityForQuantity } from "@/lib/availability";
import type { LiveStock } from "@/lib/LiveStockProvider";
import { liveQuantity, resolveCommercialState, type CommercialState } from "@/lib/commerce";

/**
 * Makes the published pricing version available to client components.
 *
 * The root layout loads the active version on the server and hands it down
 * once. Everything that renders a price — cards, buy box, cart, search — reads
 * it through `usePrice`, so there is a single resolved figure per SKU no
 * matter where it appears.
 *
 * The map is empty until the owner publishes a pricing version. When a SKU is
 * absent the product is UNPRICED: there is no catalogue fallback, because the
 * catalogue figures are unconfirmed legacy data. `usePrice` deliberately takes
 * no fallback argument, so a caller cannot reintroduce one.
 */

export type PriceMap = Record<string, { price: number; oldPrice: number | null }>;

const Ctx = createContext<PriceMap>({});

export function PricingProvider({
  prices,
  children,
}: {
  prices: PriceMap;
  children: React.ReactNode;
}) {
  const value = useMemo(() => prices, [prices]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export type UsePrice = ResolvedPrice;

function resolve(map: PriceMap, sku: string): ResolvedPrice {
  const pub = map[sku];
  if (pub) {
    return {
      price: pub.price,
      oldPrice: pub.oldPrice,
      currency: CURRENCY,
      published: true,
      status: "PUBLISHED_PRICE",
    };
  }
  return {
    price: null,
    oldPrice: null,
    currency: CURRENCY,
    published: false,
    status: "UNPUBLISHED_PRICE",
  };
}

/** Resolves one product's customer-facing price. Null unless published. */
export function usePrice(sku: string): ResolvedPrice {
  const map = useContext(Ctx);
  return useMemo(() => resolve(map, sku), [map, sku]);
}

/** Same resolution, for client code that holds many SKUs (cart, listing). */
export function usePriceResolver(): (sku: string) => ResolvedPrice {
  const map = useContext(Ctx);
  return useCallback((sku: string) => resolve(map, sku), [map]);
}

/** Raw published map. Consumers must treat a missing SKU as unpriced. */
export function usePriceMap(): PriceMap {
  return useContext(Ctx);
}

/**
 * The client-side entry point to the one commercial resolver.
 *
 * Every card, buy box, rail, search result and modal calls this and renders
 * what it returns. No component decides on its own whether to show a price or
 * which CTA to offer.
 */
export function useCommercialState(sku: string, live?: LiveStock | null): CommercialState {
  const price = usePrice(sku);
  // one reading of "has no row" shared with the server page; see commerce.ts
  const available = liveQuantity(live);
  return useMemo(
    () => resolveCommercialState(
      sku,
      price,
      // `live` without data, or no `live` at all, leaves the snapshot's answer
      // in place: a product the ERP has never heard of must not read as
      // "out of stock" (§12, and 1,983 products are in that position)
      live ? availabilityForQuantity(sku, available) : availabilityFor(sku),
    ),
    [sku, price, live, available],
  );
}
