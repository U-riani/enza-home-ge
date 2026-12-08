import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import { listProblemRows } from "@/lib/master-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The staged rows an admin needs to look at before approving an import. */
export async function GET(req: Request) {
  // §31.17: HTTP Basic is the perimeter, not the permission — without this
  // any staff account could read this, whatever its role allows
  const gate = await requirePermission("catalogue.import");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const batchId = new URL(req.url).searchParams.get("batchId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(batchId)) {
    return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
  }
  try {
    return NextResponse.json({ rows: await listProblemRows(batchId) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof AdminDbError ? err.message : "წაკითხვა ვერ მოხერხდა." },
      { status: 503 },
    );
  }
}
