"use client";

import { createContext, useContext, useMemo } from "react";
import type { Category } from "@/data/catalog";

/**
 * Category counts, handed from the server to the menus.
 *
 * The mega menu, the mobile drawer and the listing sidebar all show "how many
 * products are in this category". They used to compute that from the compiled
 * catalogue array, which only worked because the whole catalogue was in the
 * client bundle. With 4,355 products read from Supabase that is no longer true
 * — and shipping them to the browser to count them would be absurd — so the
 * server counts once and passes the totals down.
 *
 * Maps are not serialisable across the server/client boundary, so these are
 * plain objects.
 */

export type CatalogueCounts = {
  category: Record<string, number>;
  /** keyed `"<category>/<subcategory>"` */
  sub: Record<string, number>;
  total: number;
};

const EMPTY: CatalogueCounts = { category: {}, sub: {}, total: 0 };

/**
 * The tree travels the same way, and for the same reason (0031).
 *
 * The menus, the mobile drawer and the listing sidebar used to import the
 * category tree from `src/data/catalog.ts` — a literal compiled into the
 * browser bundle. Since the owner can now create and rename categories in the
 * panel, the server reads the real tree from the database once per render and
 * hands it down here, exactly as it already does with the counts.
 *
 * 🔴 AND THE COMPILED LITERAL IS NO LONGER SUBSTITUTED FOR AN EMPTY TREE.
 * It was, in two places — this default and the `useMemo` below — and by
 * 2026-12-02 it had drifted twelve paths out of date: it still offered the
 * whole „დამატებითი ავეჯი" (`extra`) branch and `dining/tv-units`, whose pages
 * answer 404, and had never heard of „მაგიდა" or „სკამი", which hold 273 and
 * 82 products. Handing that to the menu does not degrade gracefully — it puts
 * categories on the site whose pages bring nothing, which is the bug this
 * removes. A component rendered outside the provider now shows no categories,
 * which is true: it has not been given any.
 */
type CatalogueValue = { counts: CatalogueCounts; tree: Category[] };

const Ctx = createContext<CatalogueValue>({ counts: EMPTY, tree: [] });

export function CatalogueProvider({
  counts,
  tree,
  children,
}: {
  counts: CatalogueCounts;
  tree?: Category[];
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({ counts, tree: tree ?? [] }),
    [counts, tree],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCatalogueCounts(): CatalogueCounts {
  return useContext(Ctx).counts;
}

/** The categories as the owner has them now — the menus render from this. */
export function useCategoryTree(): Category[] {
  return useContext(Ctx).tree;
}
