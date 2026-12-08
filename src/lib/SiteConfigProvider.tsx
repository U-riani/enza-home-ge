"use client";

import { formatNumber } from "@/lib/format";
import { CASH_ONLY, type PaymentAvailability } from "@/lib/payment-methods";

import { createContext, useContext, useMemo } from "react";

/**
 * The campaign and the delivery rule, handed from the server to the client
 * tree (§6).
 *
 * The cart and the checkout both quote the delivery threshold, and the order
 * total is computed from the same row in the database — so all three agree by
 * construction instead of by three developers remembering the same number.
 */

export type PromotionView = {
  code: string;
  /** already in the language the page is rendered in — see lib/site-config.ts */
  title: string;
  body: string | null;
  discount_percent: number | null;
  discount_amount: number | null;
  placements: string[];
};

export type SiteConfig = {
  promotions: PromotionView[];
  delivery: { freeOver: number; fee: number };
  /**
   * Whether a card may be offered — decided on the server.
   *
   * 🔴 It cannot be decided here. A client component reads
   * `process.env.PAYMENT_PROVIDER` as `undefined` in the browser however the
   * deployment is configured, so the footer, the product tab and the checkout
   * all have to be TOLD. The fallback is cash, because the honest answer when
   * nobody has said otherwise is the one that cannot overpromise.
   */
  payment: PaymentAvailability;
};

const FALLBACK: SiteConfig = {
  promotions: [], delivery: { freeOver: 2000, fee: 60 }, payment: CASH_ONLY,
};

const Ctx = createContext<SiteConfig>(FALLBACK);

export function SiteConfigProvider({
  config,
  children,
}: {
  config: SiteConfig;
  children: React.ReactNode;
}) {
  const value = useMemo(() => config, [config]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSiteConfig(): SiteConfig {
  return useContext(Ctx);
}

/** What the shop can take, as the server decided it. */
export function usePaymentAvailability(): PaymentAvailability {
  return useSiteConfig().payment;
}

export function usePromotion(placement: string): PromotionView | null {
  const { promotions } = useSiteConfig();
  return promotions.find((p) => p.placements?.includes(placement)) ?? null;
}

/** "100 ₾" or "10%", whichever the campaign carries. */
export function promotionFigure(p: PromotionView): string {
  if (p.discount_amount !== null) return `${formatNumber(Number(p.discount_amount))} ₾`;
  if (p.discount_percent !== null) return `${p.discount_percent}%`;
  return "";
}
