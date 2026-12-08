"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";

/**
 * Live sellable stock, asked for by whoever needs it and fetched in batches.
 *
 * WHY A PROVIDER AND NOT A FETCH PER COMPONENT. The product pages are
 * prerendered — 3,204 of them — so a server-side stock read would turn the
 * whole storefront into a per-request render. The figure therefore arrives in
 * the browser. But a page shows stock in more than one place: the buy box and
 * the recommended cards below it. The first version fetched only for the buy
 * box, and the result was one page stating "102 in stock" at the top and
 * "8 in stock" on a card underneath — the live figure and the old weekly
 * snapshot, contradicting each other in one screenful.
 *
 * So every consumer registers its SKU here, the provider collects them for a
 * tick and asks once. One answer per SKU, wherever it is rendered.
 *
 * A SKU the live source has no row for comes back as `has_data: false`, and
 * the caller must keep whatever the prerendered page already said. 1,983 of
 * the 4,355 products are in that position.
 */

export type LiveStock = { available: number | null; has_data: boolean };

type Ctx = {
  stock: Record<string, LiveStock>;
  request: (sku: string) => void;
};

const Context = createContext<Ctx | null>(null);

/**
 * Figures the SERVER already resolved for this page.
 *
 * Separate from the fetched state above because of WHEN each is available.
 * `stock` fills in after a request, which is an update; a seed arrives as a
 * prop in the RSC payload, so it is there on the very first client render and
 * therefore matches the prerendered HTML exactly. Seeding in an effect instead
 * would leave the first render showing the snapshot while the server HTML
 * showed the live figure — a hydration mismatch, not an update.
 */
const Seed = createContext<Record<string, LiveStock>>({});

/** Wraps a page whose server render already quoted live stock (§12, §17). */
export function LiveStockSeed({
  stock,
  children,
}: {
  stock: Record<string, LiveStock>;
  children: React.ReactNode;
}) {
  return <Seed.Provider value={stock}>{children}</Seed.Provider>;
}

/** The API accepts 50 SKUs per call. */
const BATCH = 50;

export function LiveStockProvider({ children }: { children: React.ReactNode }) {
  const [stock, setStock] = useState<Record<string, LiveStock>>({});
  const pending = useRef<Set<string>>(new Set());
  const asked = useRef<Set<string>>(new Set());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    timer.current = null;
    const skus = [...pending.current].slice(0, BATCH);
    if (skus.length === 0) return;
    for (const sku of skus) pending.current.delete(sku);

    fetch(`/api/stock?skus=${skus.map(encodeURIComponent).join(",")}`)
      .then((res) => res.json() as Promise<{ stock: Record<string, LiveStock> | null }>)
      .then((data) => {
        if (data.stock) setStock((prev) => ({ ...prev, ...data.stock }));
      })
      .catch(() => {
        // unreachable: every caller keeps the static wording, which is honest
      })
      .finally(() => {
        // whatever is left over (more than one batch on screen) goes next tick
        if (pending.current.size > 0 && timer.current === null) {
          timer.current = setTimeout(flush, 0);
        }
      });
  }, []);

  const request = useCallback((sku: string) => {
    if (!sku || asked.current.has(sku)) return;
    asked.current.add(sku);
    pending.current.add(sku);
    if (timer.current === null) timer.current = setTimeout(flush, 40);
  }, [flush]);

  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);

  return (
    <Context.Provider value={{ stock, request }}>{children}</Context.Provider>
  );
}

/**
 * One SKU's live stock, or null until it is known.
 *
 * Null is also the answer when no provider is mounted, which keeps every
 * existing caller on the prerendered wording instead of breaking it.
 * A page that seeded its figures answers from the seed until its own request
 * comes back, so the first client render is identical to the server's.
 */
export function useLiveStock(sku: string): LiveStock | null {
  const ctx = useContext(Context);
  const seed = useContext(Seed);
  const request = ctx?.request;

  // asked for even when seeded: an ISR page can be an hour old, and the
  // fetched figure replaces the seeded one the moment it arrives
  useEffect(() => {
    if (request && sku) request(sku);
  }, [request, sku]);

  return ctx?.stock[sku] ?? seed[sku] ?? null;
}

/**
 * Everything this page knows about live stock so far.
 *
 * For a caller that has to answer about a SKU it did not ask for — the basket
 * guard, which is handed whatever product a button passes it. A SKU nobody has
 * requested is simply absent, and the caller must treat that as "no figure",
 * never as zero.
 */
export function useLiveStockMap(): Record<string, LiveStock> {
  const ctx = useContext(Context);
  const seed = useContext(Seed);
  const stock = ctx?.stock;
  // memoised on the two sources, so callers can put this in a dependency list
  // without rebuilding on every render
  return useMemo(() => ({ ...seed, ...(stock ?? {}) }), [seed, stock]);
}

/**
 * Live stock for a list of SKUs whose length changes between renders.
 *
 * `useLiveStock` is one hook per SKU, so it cannot be called in a loop over a
 * basket. This asks for the whole list in one effect and returns whatever has
 * arrived; a SKU with no row is simply absent, as everywhere else.
 */
export function useLiveStockFor(skus: string[]): Record<string, LiveStock> {
  const ctx = useContext(Context);
  const seed = useContext(Seed);
  const request = ctx?.request;
  // a string, so the effect does not re-run on every new array of the same SKUs
  const key = skus.join(",");

  useEffect(() => {
    if (!request || !key) return;
    for (const sku of key.split(",")) request(sku);
  }, [request, key]);

  const out: Record<string, LiveStock> = {};
  for (const sku of skus) {
    const row = ctx?.stock[sku] ?? seed[sku];
    if (row) out[sku] = row;
  }
  return out;
}
