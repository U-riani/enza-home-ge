"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import type { Product } from "@/data/product-shape";
import { availabilityForQuantity, type Availability } from "./availability";
import { liveQuantity } from "./commerce";
import { useLiveStock } from "./LiveStockProvider";

/**
 * Order-request flow.
 *
 * Deliberately NOT a checkout: nothing is charged and no order is fulfilled.
 * The form collects what the sales team needs to call the customer back, and
 * `submitOrderRequest` is the single seam to swap for the client's real
 * ordering system later.
 */

export type OrderRequest = {
  sku: string;
  /**
   * The URL slug, used to build the product link — NOT the database id.
   *
   * It is deliberately not sent: `special_order_requests.product_id` is a
   * `uuid`, and posting this would make every request fail on the cast.
   * The database resolves the real id from the SKU in the snapshot
   * (migration 0026), which is also the figure the customer actually saw.
   */
  productId: string;
  productName: string;
  /** absolute product URL, so the owner can open exactly what was requested */
  productUrl: string;
  quantity: number;
  color?: string;
  fullName: string;
  phone: string;
  email: string;
  comment: string;
  availabilityState: Availability["state"];
  leadTime: string | null;
  /** false when this is a price enquiry rather than a priced order */
  priceKnown: boolean;
  /** the confirmed price, when one exists */
  price: number | null;
};

export type OrderResult = { ok: true; reference: string } | { ok: false; error: string };

/**
 * Sends the request to the server, which records it in Supabase.
 *
 * This used to write to the visitor's own `localStorage` and return an invented
 * reference: the customer was told "request received" and the owner received
 * nothing at all. The reference below is the one stored in the database, so a
 * customer quoting it on the phone finds a real record.
 */
export async function submitOrderRequest(req: OrderRequest): Promise<OrderResult> {
  const t = useT();
  if (!req.phone.trim()) {
    return { ok: false, error: t("მიუთითეთ ტელეფონის ნომერი.") };
  }
  if (!req.fullName.trim()) {
    return { ok: false, error: t("მიუთითეთ სახელი.") };
  }

  try {
    const res = await fetch("/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "PRODUCT",
        items: [
          {
            sku: req.sku,
            name: req.productName,
            quantity: req.quantity,
            color: req.color ?? null,
            unitPrice: req.price,
            url: req.productUrl,
          },
        ],
        fullName: req.fullName,
        phone: req.phone,
        email: req.email,
        comment: req.comment,
        availabilityState: req.availabilityState,
        leadTime: req.leadTime,
        priceKnown: req.priceKnown,
        totalPrice: req.price === null ? null : req.price * req.quantity,
        sourceUrl: req.productUrl,
      }),
    });
    const data = (await res.json()) as OrderResult;
    // a failed request is reported as failed — never as a reference the sales
    // team will not find
    if (!res.ok || !data.ok) {
      return { ok: false, error: ("error" in data && data.error) || t("მოთხოვნა ვერ გაიგზავნა.") };
    }
    return data;
  } catch {
    return { ok: false, error: t("კავშირი ვერ შედგა — სცადეთ თავიდან.") };
  }
}

type Ctx = {
  product: Product | null;
  open: (product: Product, quantity?: number, color?: string) => void;
  close: () => void;
  quantity: number;
  color?: string;
  availability: Availability | null;
};

const OrderContext = createContext<Ctx | null>(null);

export function OrderProvider({ children }: { children: React.ReactNode }) {
  const t = useT();
  const [product, setProduct] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [color, setColor] = useState<string | undefined>();

  /**
   * The same live figure the buy box shows (§12, §17).
   *
   * This provider read the Excel snapshot, so the dialog opened from the buy
   * box's own button could contradict it: on 2026-10-21 the page said
   * t("მარაგშია — 2 ერთეული") and the dialog two clicks later said 8. The wrong
   * figure was not only shown, it was stored on the request as
   * `availability_state`, which is the record of what the customer was looking
   * at when they asked to be called (§30).
   *
   * The dialog is mounted in the root layout, outside the page's seed, so this
   * reads the fetched figure — which is in by the time anyone clicks, because
   * the buy box asked for it on mount.
   */
  const live = useLiveStock(product?.sku ?? "");

  const open = useCallback((p: Product, q = 1, c?: string) => {
    setProduct(p);
    setQuantity(q);
    setColor(c);
  }, []);
  const close = useCallback(() => setProduct(null), []);

  const value = useMemo<Ctx>(
    () => ({
      product,
      open,
      close,
      quantity,
      color,
      availability: product
        ? availabilityForQuantity(product.sku, liveQuantity(live))
        : null,
    }),
    [product, open, close, quantity, color, live],
  );

  return <OrderContext.Provider value={value}>{children}</OrderContext.Provider>;
}

export function useOrder(): Ctx {
  const ctx = useContext(OrderContext);
  if (!ctx) throw new Error("useOrder must be used inside <OrderProvider>");
  return ctx;
}
