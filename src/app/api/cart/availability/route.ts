import { NextResponse } from "next/server";
import { checkCartAvailability } from "@/lib/stock-check";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The basket's stock check (§20).
 *
 * Read-only and public, like `/api/products`: it answers about the SKUs in
 * the request and nothing else. An unavailable answer (`rows: null`) is not
 * an error — the checkout continues and the order's own check decides, which
 * is the only check that can be authoritative anyway (§21).
 */
export async function POST(req: Request) {
  let body: { items?: { sku?: unknown; quantity?: unknown }[] };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const items = (Array.isArray(body.items) ? body.items : [])
    .map((i) => ({ sku: String(i?.sku ?? "").trim(), quantity: Number(i?.quantity) }))
    .filter((i) => i.sku && Number.isFinite(i.quantity))
    .slice(0, 50);

  if (items.length === 0) {
    return NextResponse.json({ rows: [] });
  }

  const rows = await checkCartAvailability(items);
  return NextResponse.json({ rows });
}
