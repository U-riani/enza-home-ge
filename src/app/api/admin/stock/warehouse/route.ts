import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import { createWarehouse, setWarehouseSellable } from "@/lib/stock-admin";
import { recordAdminAction } from "@/lib/admin-audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Warehouses (§11).
 *
 * They will arrive from APEX, but they are created here by hand in the
 * meantime: without a warehouse there is nowhere for stock to live, and the
 * whole model would be untestable until the integration day.
 */
export async function POST(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("stock.sync");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { code?: string; name?: string; sellable?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }
  const code = String(body.code ?? "").trim();
  const name = String(body.name ?? "").trim();
  if (!code || !name) {
    return NextResponse.json({ error: "კოდი და დასახელება სავალდებულოა." }, { status: 400 });
  }
  try {
    const created = await createWarehouse(code, name, Boolean(body.sellable));
    await recordAdminAction({
      entityType: "warehouse", entityId: created[0]?.id ?? code, action: "INSERT",
      to: `${code} · ${name}${body.sellable ? " · ონლაინ" : ""}`, by: gate.by,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof AdminDbError ? err.message : "ვერ შეინახა.";
    return NextResponse.json({ error: msg }, { status: 503 });
  }
}

export async function PATCH(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("stock.sync");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { id?: string; sellable?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }
  const id = String(body.id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
  }
  try {
    await setWarehouseSellable(id, Boolean(body.sellable));
    // this switch decides what the shop is allowed to sell at all
    await recordAdminAction({
      entityType: "warehouse", entityId: id, action: "UPDATE",
      field: "is_sellable_online", to: String(Boolean(body.sellable)), by: gate.by,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof AdminDbError ? err.message : "ვერ შეინახა.";
    return NextResponse.json({ error: msg }, { status: 503 });
  }
}
