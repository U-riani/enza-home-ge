import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import { releaseReservations } from "@/lib/stock-admin";
import { SYNC_MESSAGES } from "@/lib/stock-sync-codes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Releases pending-deduction holds once APEX has shown the movement (§15.3).
 *
 * A separate route from the sync on purpose: §16 forbids synchronisation from
 * touching reservations at all, so this is a decision someone takes, with the
 * evidence in front of them, and the database refuses it when the evidence
 * does not hold.
 */
export async function POST(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("stock.sync");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { ids?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const ids = Array.isArray(body.ids)
    ? body.ids
        .filter((id): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id))
        .slice(0, 500)
    : [];
  if (ids.length === 0) {
    return NextResponse.json({ error: SYNC_MESSAGES.NO_RESERVATIONS }, { status: 400 });
  }

  try {
    const result = await releaseReservations(ids, gate.by);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const raw = err instanceof AdminDbError ? err.message : "";
    const key = Object.keys(SYNC_MESSAGES).find((k) => raw.includes(k));
    if (key) return NextResponse.json({ error: SYNC_MESSAGES[key] }, { status: 400 });
    if (raw.includes("SUPABASE_SERVICE_ROLE_KEY") || raw.includes("ბაზასთან კავშირი")) {
      return NextResponse.json({ error: raw }, { status: 503 });
    }
    return NextResponse.json({ error: "ჯავშნები ვერ გათავისუფლდა." }, { status: 503 });
  }
}
