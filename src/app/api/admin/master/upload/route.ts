import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import { createBatch, previewBatch, stageRows, type MasterRow } from "@/lib/master-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Stages an uploaded Product Master file and returns the preview.
 *
 * Nothing in the catalogue changes here — §9 asks for validation and a preview
 * before the commit, and this is the first half. The admin sees what would be
 * created, updated, skipped or rejected, and applies it separately.
 *
 * Behind `middleware.ts`'s admin password.
 */
export async function POST(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("catalogue.import");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { fileName?: string; mode?: string; rows?: MasterRow[] };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (rows.length === 0) {
    return NextResponse.json({ error: "ფაილში ვერცერთი სტრიქონი ვერ წავიკითხე." }, { status: 400 });
  }
  if (rows.length > 20000) {
    return NextResponse.json({ error: "ფაილი ძალიან დიდია (20,000 სტრიქონზე მეტი)." }, { status: 413 });
  }

  try {
    const batchId = await createBatch(
      body.fileName ?? "upload.xlsx",
      "admin",
      body.mode === "full" ? "full" : "partial",
    );
    await stageRows(batchId, rows);
    const counts = await previewBatch(batchId);
    return NextResponse.json({ batchId, counts });
  } catch (err) {
    const message = err instanceof AdminDbError ? err.message : "ატვირთვა ვერ მოხერხდა.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
