import { LiveStockSeed } from "@/lib/LiveStockProvider";
import { liveStockFor } from "@/lib/stock-seed";

/**
 * Hands a page's server-read stock figures to the cards inside it (§12, §17).
 *
 * Every surface that draws a product card — the listing, the rails, outlet,
 * a campaign, search — printed the quantity from the Excel snapshot baked
 * into the repo until the browser corrected it. One wrap puts the ERP's
 * figure in the HTML instead, and because the figures arrive as a prop they
 * are already there on the first client render, so nothing is corrected
 * afterwards and nothing can mismatch.
 *
 * A SKU the live source has no row for is absent from the answer and the card
 * keeps the snapshot's wording — that is the designed behaviour, not a gap
 * (§12).
 */
export async function SeedStock({
  skus,
  children,
}: {
  skus: string[];
  children: React.ReactNode;
}) {
  return <LiveStockSeed stock={await liveStockFor(skus)}>{children}</LiveStockSeed>;
}
