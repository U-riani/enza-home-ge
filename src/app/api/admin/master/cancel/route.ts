import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import { cancelBatch } from "@/lib/master-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Drops a staged batch the admin decided against. */
export async function POST(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("catalogue.import");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { batchId?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }
  const batchId = String(body.batchId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(batchId)) {
    return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
  }
  try {
    await cancelBatch(batchId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof AdminDbError ? err.message : "ვერ მოხერხდა.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
