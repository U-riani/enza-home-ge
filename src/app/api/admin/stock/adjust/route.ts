import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import { adjust } from "@/lib/stock-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Sets a manual stock correction (§33).
 *
 * The reason is required by the database, not just by this form: a correction
 * whose "why" is optional is one nobody can explain a week later.
 */
export async function POST(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("stock.adjust");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { inventoryId?: string; value?: number; reason?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const id = String(body.inventoryId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
  }
  const value = Number(body.value);
  if (!Number.isInteger(value) || Math.abs(value) > 100000) {
    return NextResponse.json({ error: "კორექტირება მთელი რიცხვი უნდა იყოს." }, { status: 400 });
  }
  const reason = String(body.reason ?? "").trim();
  if (reason.length < 3) {
    return NextResponse.json({ error: "მიუთითეთ მიზეზი." }, { status: 400 });
  }

  try {
    await adjust(id, value, reason, gate.by);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof AdminDbError ? err.message : "ვერ შეინახა.";
    return NextResponse.json({ error: msg }, { status: 503 });
  }
}
