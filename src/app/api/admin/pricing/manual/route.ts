import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requirePermission } from "@/lib/staff-admin";
import { ADMIN_CATALOGUE_TAG, AdminDbError } from "@/lib/admin-db";
import { refreshStorefront } from "@/lib/revalidate";
import { UnknownSkuError, setManualPrice } from "@/lib/price-table-admin";
import { validatePriceEdit } from "@/lib/price-table";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Correcting one product's price by hand (owner's request, 2026-11-21).
 *
 * 🔴 THE SAME PERMISSION AS AN IMPORT, because it is the same act: this
 * publishes a price version that the shop serves to every customer. A screen
 * that let `pricing.view` change a figure would make the import's permission
 * decorative.
 *
 * 🔴 AND IT VALIDATES SERVER-SIDE. The form checks the same things, but the
 * form is a courtesy — this route is reachable with any body, and `0`, `-5`,
 * `""` and `"abc"` all mean „not a price". `product_prices` refuses them a
 * third time.
 */
export async function POST(req: Request) {
  const gate = await requirePermission("pricing.publish");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { sku?: unknown; price?: unknown; oldPrice?: unknown; reason?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const sku = String(body.sku ?? "").trim();
  if (!sku || sku.length > 64) {
    return NextResponse.json({ error: "SKU არასწორია." }, { status: 400 });
  }

  const checked = validatePriceEdit(body.price, body.oldPrice);
  if (!checked.ok) {
    return NextResponse.json({ error: checked.error }, { status: 400 });
  }

  const reason = String(body.reason ?? "").trim().slice(0, 300) || "ხელით კორექტირება";

  try {
    const result = await setManualPrice(sku, checked.value, gate.by, reason);
    /**
     * The shop, then the panel's own cached catalogue — in that order and
     * both of them. A price the owner has just corrected and cannot see is
     * indistinguishable from one that did not save.
     */
    refreshStorefront();
    revalidateTag(ADMIN_CATALOGUE_TAG, { expire: 0 });
    return NextResponse.json({ ok: true, note: checked.note, ...result });
  } catch (err) {
    // the caller's own mistake, and it has to read as one rather than as
    // „the database is down"
    if (err instanceof UnknownSkuError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const raw = err instanceof AdminDbError ? err.message : "";
    if (raw.includes("SUPABASE_SERVICE_ROLE_KEY") || raw.includes("ბაზასთან კავშირი")) {
      return NextResponse.json({ error: raw }, { status: 503 });
    }
    return NextResponse.json(
      { error: raw || "ფასი ვერ გამოქვეყნდა." }, { status: 503 },
    );
  }
}
