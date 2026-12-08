import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError, selectAdmin } from "@/lib/admin-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Every SKU in the catalogue, for the price screen's preview.
 *
 * The preview used to check uploaded rows against the 600 products compiled
 * into the bundle, so a price for any of the other 3,755 was reported as "not
 * in the catalogue" — while the publish route, which asks the database,
 * accepted it. A preview that disagrees with the thing it previews is worse
 * than none.
 */
export async function GET() {
  // §31.17: HTTP Basic is the perimeter, not the permission — without this
  // any staff account could read this, whatever its role allows
  const gate = await requirePermission("catalogue.view");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    /**
     * Every SKU in the catalogue, for the import screen's "is this product
     * ours?" check. Bounded on purpose: an unbounded `for(;;)` against a
     * growing table is a runaway waiting for a bad day, and 20,000 products
     * is far past anything this shop will hold.
     */
    const PAGE = 1000;
    const MAX_PAGES = 20;
    const out: { sku: string; name: string }[] = [];
    let complete = true;
    for (let page = 0; ; page += 1) {
      if (page >= MAX_PAGES) { complete = false; break; }
      const rows = await selectAdmin<{ sku: string; name_ka: string }[]>(
        `products?select=sku,name_ka&order=sku,id&limit=${PAGE}&offset=${page * PAGE}`,
      );
      out.push(...rows.map((r) => ({ sku: r.sku, name: r.name_ka })));
      if (rows.length < PAGE) break;
    }
    return NextResponse.json(
      { products: out, complete },
      {
        // ~170 KB on every visit to the pricing screen, and the catalogue does
        // not change between two uploads. Private: this is one admin's answer.
        headers: { "Cache-Control": "private, max-age=300" },
      },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof AdminDbError ? err.message : "ვერ წაიკითხა.", products: [] },
      { status: 503 },
    );
  }
}
