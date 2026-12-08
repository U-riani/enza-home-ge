"use client";

import { useRef } from "react";
import { setActiveLocale, setActiveStockMessages, type StockMessages } from "@/lib/availability";
import { useLocale } from "@/lib/LocaleProvider";

/**
 * Hands the owner's out-of-stock wording to the client bundle (§29).
 *
 * The server and the browser run separate module instances, so the wording has
 * to be installed in each. Installing happens during the first render, before
 * any child calls `availabilityFor`, so there is no frame where a card shows
 * the default sentence and the page beside it shows the owner's.
 *
 * It used to carry published stock and MTS/MTO datasets as well. Those reads
 * were retired: the upload that wrote them was replaced by the APEX
 * integration, quantities now arrive live through `LiveStockProvider`, and
 * what remains — orderability and lead times — comes from the snapshots
 * compiled into `src/data`, which `availability.ts` holds by default.
 */
export function BusinessDataProvider({
  messages,
  children,
}: {
  messages?: Partial<StockMessages> | null;
  children: React.ReactNode;
}) {
  const locale = useLocale();
  const primed = useRef(false);
  if (!primed.current) {
    setActiveStockMessages(messages ?? null);
    // the same install, for the language: the engine's own sentences („in
    // stock — 3 pcs") are composed here, not in a component
    setActiveLocale(locale);
    primed.current = true;
  }
  return <>{children}</>;
}
