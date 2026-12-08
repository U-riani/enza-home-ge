import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { isDataset } from "@/lib/datasets";
import { priceHistory, toVersionMeta } from "@/lib/pricing-publish";
import { ADMIN_DB_READY } from "@/lib/admin-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ dataset: string }> },
) {
  // §31.17: HTTP Basic is the perimeter, not the permission — without this
  // any staff account could read this, whatever its role allows
  const gate = await requirePermission("pricing.view");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { dataset } = await ctx.params;
  if (!isDataset(dataset)) {
    return NextResponse.json({ error: "უცნობი მონაცემთა ნაკრები." }, { status: 400 });
  }
  // pricing moved to Supabase; the other two are frozen until APEX supplies them
  if (dataset === "pricing") {
    if (!ADMIN_DB_READY) return NextResponse.json({ history: [] });
    try {
      return NextResponse.json({ history: (await priceHistory(20)).map(toVersionMeta) });
    } catch {
      return NextResponse.json({ history: [] });
    }
  }
  /**
   * Stock and MTS/MTO have no history to show: the uploads that produced
   * versions were retired when APEX became the source, and the blob store
   * that held the old ones belongs to a Vercel account whose store is now
   * suspended. An empty list is the truth; reading a store that cannot
   * answer would have reported the same thing as a failure.
   */
  return NextResponse.json({ history: [] });
}
