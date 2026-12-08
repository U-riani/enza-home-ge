import { NextResponse } from "next/server";
import { checkCartAvailability } from "@/lib/stock-check";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Live sellable stock for a handful of SKUs (§12, §17).
 *
 * Exists because the product pages are prerendered — 3,204 of them — and a
 * server-side stock read on those pages would turn the whole storefront into a
 * per-request render. The page ships static with its lead-time wording, and the
 * buy box replaces the figure from here.
 *
 * It goes through `check_cart_availability`, the same SECURITY DEFINER function
 * the checkout guard uses, so there is one definition of "sellable" and the
 * stock tables stay unreadable with the anon key. The quantity asked for is 1
 * because this call is about display, not about reserving anything.
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("skus") ?? "";
  const skus = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);

  if (skus.length === 0) return NextResponse.json({ stock: {} });

  const rows = await checkCartAvailability(skus.map((sku) => ({ sku, quantity: 1 })));

  // an unreachable check is not an error: the caller keeps the static wording
  if (!rows) return NextResponse.json({ stock: null });

  const stock: Record<string, { available: number | null; has_data: boolean }> = {};
  for (const row of rows) {
    stock[row.sku] = { available: row.available, has_data: row.has_stock_data };
  }
  return NextResponse.json({ stock });
}
