import { NextResponse } from "next/server";
import { getProductsBySlugs } from "@/lib/catalogue";

export const runtime = "nodejs";

/** A basket or a wishlist never holds many products; this is a sanity bound. */
const MAX_IDS = 100;

/**
 * Resolves product slugs to products, for the client store.
 *
 * The cart and the wishlist live in `localStorage` as bare slugs, and the
 * browser used to turn those back into products by looking them up in the
 * compiled catalogue array. With the catalogue in Supabase that array is no
 * longer shipped, so the lookup happens here.
 *
 * It asks the database for these slugs only. Filtering the whole catalogue
 * here would make a two-item basket cost a full catalogue read on a request
 * path — the shape of failure that took the first deployment's dynamic routes
 * down when one upstream response came back truncated.
 *
 * Resolving rather than snapshotting is deliberate: a basket row then always
 * shows the product as it is now, and a product that has been withdrawn
 * disappears from the basket instead of lingering as a stale copy of itself.
 * Prices are NOT part of this response — those come from the pricing provider.
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("ids") ?? "";
  const ids = raw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, MAX_IDS);
  if (ids.length === 0) return NextResponse.json({ products: [] });

  const products = await getProductsBySlugs(ids);

  return NextResponse.json(
    { products },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
