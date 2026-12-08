import { NextResponse } from "next/server";
import { searchResolved } from "@/lib/catalogue";

export const runtime = "nodejs";

/**
 * Product search for the header overlay.
 *
 * The overlay used to search a compiled array in the browser. That stopped
 * being viable at 4,355 products: shipping the catalogue to every visitor just
 * so they can type into a box is several megabytes for a feature most of them
 * never open. The search now runs on the server: the database narrows the
 * catalogue to candidates, the usual scoring ranks them, and the response
 * carries only what a suggestion row draws.
 */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return NextResponse.json({ products: [] });

  // a Georgian word typed in Latin („divani") is tried in Georgian when what
  // was typed finds nothing — see `searchResolved`
  const { products } = await searchResolved(q, 6);
  const hits = products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    subtitle: p.subtitle,
    image: p.images[0] ?? null,
  }));

  return NextResponse.json(
    { products: hits },
    // suggestions may lag a catalogue edit by a minute; they are a shortcut to
    // a product page, not a source of truth about it
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  );
}
