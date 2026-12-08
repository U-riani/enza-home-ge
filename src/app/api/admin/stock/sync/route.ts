import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import { applyStockSync, type SyncFeedRow } from "@/lib/stock-admin";
import { SYNC_MESSAGES } from "@/lib/stock-sync-codes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 14,284 rows is the specification's own example; this leaves room above it. */
const MAX_ROWS = 50_000;

/**
 * Applies an APEX stock feed (§17, §18).
 *
 * The route decides nothing about the data. It normalises the shape, applies
 * the warehouse the admin chose when the file carries no warehouse column,
 * and hands everything else — matching, validating, counting, logging — to
 * `apply_stock_sync`, so a file today and an integration service later go
 * through exactly the same rules.
 *
 * A row with an unreadable quantity is deliberately NOT dropped here: sent
 * on, it comes back counted as a failure with its line number, which is what
 * an admin needs. Dropped, it would simply be missing.
 */
export async function POST(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("stock.sync");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: {
    rows?: unknown;
    warehouseCode?: unknown;
    apply?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  if (!Array.isArray(body.rows)) {
    return NextResponse.json({ error: SYNC_MESSAGES.FEED_NOT_AN_ARRAY }, { status: 400 });
  }
  if (body.rows.length === 0) {
    return NextResponse.json({ error: SYNC_MESSAGES.FEED_EMPTY }, { status: 400 });
  }
  if (body.rows.length > MAX_ROWS) {
    return NextResponse.json(
      { error: `ფაილი ძალიან დიდია — მაქსიმუმ ${MAX_ROWS.toLocaleString("ka-GE")} ხაზი.` },
      { status: 413 },
    );
  }

  const fallback =
    typeof body.warehouseCode === "string" ? body.warehouseCode.trim().slice(0, 60) : "";

  const rows: SyncFeedRow[] = body.rows.map((entry) => {
    const row = (entry ?? {}) as Record<string, unknown>;
    const quantity = Number(row.quantity);
    return {
      product_code: String(row.product_code ?? "").trim().slice(0, 120),
      warehouse_code:
        String(row.warehouse_code ?? "").trim().slice(0, 60) || fallback,
      quantity: Number.isInteger(quantity) && quantity >= 0 ? quantity : null,
    };
  });

  const by = gate.by;
  // writing requires saying so; anything else is a dry run
  const dryRun = body.apply !== true;

  try {
    const result = await applyStockSync(rows, by, dryRun);
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    const raw = err instanceof AdminDbError ? err.message : "";
    const key = Object.keys(SYNC_MESSAGES).find((k) => raw.includes(k));
    if (key) return NextResponse.json({ error: SYNC_MESSAGES[key] }, { status: 400 });
    if (raw.includes("SUPABASE_SERVICE_ROLE_KEY") || raw.includes("ბაზასთან კავშირი")) {
      return NextResponse.json({ error: raw }, { status: 503 });
    }
    return NextResponse.json({ error: "სინქრონიზაცია ვერ შესრულდა." }, { status: 503 });
  }
}
