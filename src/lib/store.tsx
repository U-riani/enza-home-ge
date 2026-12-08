"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState,
} from "react";
import type { Product } from "@/data/product-shape";
import { usePriceMap } from "@/lib/PricingProvider";
import { availabilityForQuantity } from "@/lib/availability";
import { liveQuantity } from "@/lib/commerce";
import { useLiveStockMap } from "@/lib/LiveStockProvider";

export type CartLine = { id: string; qty: number; color?: string };

type State = { cart: CartLine[]; wishlist: string[]; ready: boolean };

type Action =
  | { type: "hydrate"; state: Omit<State, "ready"> }
  | { type: "add"; id: string; qty: number; color?: string }
  | { type: "remove"; id: string }
  | { type: "setQty"; id: string; qty: number }
  | { type: "clearCart" }
  | { type: "toggleWish"; id: string }
  | { type: "removeWish"; id: string };

const KEY = "enza-ge-store-v1";

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "hydrate":
      return { ...action.state, ready: true };
    case "add": {
      const hit = state.cart.find((l) => l.id === action.id && l.color === action.color);
      const cart = hit
        ? state.cart.map((l) =>
            l === hit ? { ...l, qty: Math.min(l.qty + action.qty, 99) } : l,
          )
        : [...state.cart, { id: action.id, qty: action.qty, color: action.color }];
      return { ...state, cart };
    }
    case "remove":
      return { ...state, cart: state.cart.filter((l) => l.id !== action.id) };
    case "setQty":
      return {
        ...state,
        cart: action.qty <= 0
          ? state.cart.filter((l) => l.id !== action.id)
          : state.cart.map((l) => (l.id === action.id ? { ...l, qty: Math.min(action.qty, 99) } : l)),
      };
    case "clearCart":
      return { ...state, cart: [] };
    case "toggleWish":
      return {
        ...state,
        wishlist: state.wishlist.includes(action.id)
          ? state.wishlist.filter((w) => w !== action.id)
          : [...state.wishlist, action.id],
      };
    case "removeWish":
      return { ...state, wishlist: state.wishlist.filter((w) => w !== action.id) };
    default:
      return state;
  }
}

export type CartItem = {
  product: Product;
  line: CartLine;
  /** null when the product has no published official price */
  unitPrice: number | null;
  /** null when the line cannot be costed */
  total: number | null;
};

type Ctx = {
  ready: boolean;
  cart: CartLine[];
  cartItems: CartItem[];
  cartCount: number;
  /** sum of the lines that carry a published price */
  cartTotal: number;
  /** true when the basket holds a line with no published price */
  hasUnpricedLines: boolean;
  /** false while any line is unpriced — blocks a priced checkout */
  canCheckout: boolean;
  /** a product may only enter the priced basket once it has a published price */
  isPurchasable: (sku: string) => boolean;
  wishlist: string[];
  wishlistProducts: Product[];
  /**
   * Takes the product itself, not just its id: the browser no longer carries a
   * catalogue it could look the id up in, and the caller always has the product
   * in hand anyway.
   */
  addToCart: (product: Product, qty?: number, color?: string) => void;
  removeFromCart: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  clearCart: () => void;
  toggleWishlist: (id: string) => void;
  removeFromWishlist: (id: string) => void;
  isWished: (id: string) => boolean;
  /** mini-basket drawer */
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
};

const StoreContext = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { cart: [], wishlist: [], ready: false });
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY);
      const parsed = raw ? JSON.parse(raw) : { cart: [], wishlist: [] };
      dispatch({
        type: "hydrate",
        state: { cart: parsed.cart ?? [], wishlist: parsed.wishlist ?? [] },
      });
    } catch {
      dispatch({ type: "hydrate", state: { cart: [], wishlist: [] } });
    }
  }, []);

  useEffect(() => {
    if (!state.ready) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ cart: state.cart, wishlist: state.wishlist }));
    } catch {
      /* private mode / blocked storage — the session simply is not remembered */
    }
  }, [state]);

  /**
   * Products behind the stored ids.
   *
   * `null` marks an id the server has answered about and does not have — a
   * withdrawn or hidden product. It is kept so the same id is never requested
   * twice, and so a missing product drops out of the basket rather than
   * reappearing as a blank row.
   */
  const [resolved, setResolved] = useState<Record<string, Product | null>>({});
  const inFlight = useRef<Set<string>>(new Set());

  const referencedIds = useMemo(
    () => Array.from(new Set([...state.cart.map((l) => l.id), ...state.wishlist])),
    [state.cart, state.wishlist],
  );

  useEffect(() => {
    if (!state.ready) return;
    const missing = referencedIds.filter(
      (id) => !(id in resolved) && !inFlight.current.has(id),
    );
    if (missing.length === 0) return;
    for (const id of missing) inFlight.current.add(id);

    let cancelled = false;
    fetch(`/api/products?ids=${missing.map(encodeURIComponent).join(",")}`)
      .then((r) => (r.ok ? r.json() : { products: [] }))
      .then((data: { products: Product[] }) => {
        if (cancelled) return;
        setResolved((prev) => {
          const next = { ...prev };
          for (const p of data.products ?? []) next[p.id] = p;
          // an id the response did not carry is absent, and is recorded as such
          for (const id of missing) if (!(id in next)) next[id] = null;
          return next;
        });
      })
      .catch(() => {
        // a failed request leaves the ids unresolved and retryable; the basket
        // shows its loading state rather than claiming to be empty
        for (const id of missing) inFlight.current.delete(id);
      });

    return () => {
      cancelled = true;
    };
  }, [state.ready, referencedIds, resolved]);

  const pending = state.ready && referencedIds.some((id) => !(id in resolved));

  // line totals use the published price when one exists, so the basket and the
  // product page can never disagree about what something costs
  const priceMap = usePriceMap();
  /**
   * Live stock, for the one question this provider has to answer: may this
   * product enter the priced basket?
   *
   * The guard used to read the Excel snapshot, which says nothing the checkout
   * acts on. `check_cart_availability` refuses a line whose product has a
   * stock row with not enough in it, so a shelf the ERP calls empty has to be
   * refused here too — otherwise the basket fills with lines the last step
   * rejects (§20, §29). A SKU nobody has asked about is absent from the map
   * and falls through to the snapshot's answer, exactly as everywhere else.
   */
  const live = useLiveStockMap();
  const orderableNow = useCallback(
    (sku: string) => availabilityForQuantity(sku, liveQuantity(live[sku])),
    [live],
  );
  const cartItems = useMemo(
    () =>
      state.cart
        .map((line) => {
          const product = resolved[line.id];
          if (!product) return null;
          // no catalogue fallback: an unpriced line stays visible but cannot
          // be costed, so it can never contribute an invented figure to a total
          const published = priceMap[product.sku];
          const unitPrice = published ? published.price : null;
          return {
            product,
            line,
            unitPrice,
            total: unitPrice === null ? null : unitPrice * line.qty,
          };
        })
        .filter((x): x is CartItem => x !== null),
    [state.cart, priceMap, resolved],
  );
  const hasUnpricedLines = cartItems.some((i) => i.total === null);

  const value: Ctx = {
    // not ready until the stored ids have been turned back into products —
    // otherwise a full basket renders as an empty one for a moment
    ready: state.ready && !pending,
    cart: state.cart,
    cartItems,
    cartCount: state.cart.reduce((n, l) => n + l.qty, 0),
    cartTotal: cartItems.reduce((n, i) => n + (i.total ?? 0), 0),
    hasUnpricedLines,
    canCheckout: cartItems.length > 0 && !hasUnpricedLines,
    isPurchasable: (sku: string) => {
      const a = orderableNow(sku);
      return Boolean(priceMap[sku]) && a.canOrder && !a.knownEmpty;
    },
    wishlist: state.wishlist,
    wishlistProducts: state.wishlist
      .map((id) => resolved[id])
      .filter((p): p is Product => Boolean(p)),
    // an unpriced product cannot enter the priced basket at all; the product
    // page routes it to the price-request flow instead
    addToCart: useCallback(
      (product, qty = 1, color) => {
        // §20: only a confirmed price + an orderable product may enter the
        // priced basket. Everything else routes to the enquiry flow.
        if (!product) return;
        if (!priceMap[product.sku]) return;
        const a = orderableNow(product.sku);
        if (!a.canOrder || a.knownEmpty) return;
        // seed the resolver from the product in hand, so the drawer opens with
        // the row already drawn instead of waiting on a round trip
        setResolved((prev) => (prev[product.id] ? prev : { ...prev, [product.id]: product }));
        dispatch({ type: "add", id: product.id, qty, color });
        setDrawerOpen(true);
      },
      [priceMap, orderableNow],
    ),
    removeFromCart: useCallback((id) => dispatch({ type: "remove", id }), []),
    setQty: useCallback((id, qty) => dispatch({ type: "setQty", id, qty }), []),
    clearCart: useCallback(() => dispatch({ type: "clearCart" }), []),
    toggleWishlist: useCallback((id) => dispatch({ type: "toggleWish", id }), []),
    removeFromWishlist: useCallback((id) => dispatch({ type: "removeWish", id }), []),
    isWished: useCallback((id) => state.wishlist.includes(id), [state.wishlist]),
    drawerOpen,
    openDrawer: useCallback(() => setDrawerOpen(true), []),
    closeDrawer: useCallback(() => setDrawerOpen(false), []),
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Ctx {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside <StoreProvider>");
  return ctx;
}
