import { NextResponse } from "next/server";
import { refreshStorefront } from "@/lib/revalidate";
import { requirePermission } from "@/lib/staff-admin";
import { ADMIN_DB_READY, AdminDbError } from "@/lib/admin-db";
import { isDataset } from "@/lib/datasets";
import { activeVersion, rollbackTo, toVersionMeta } from "@/lib/pricing-publish";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Restores an earlier price list.
 *
 * 🔴 THIS WAS BROKEN AND NOBODY COULD HAVE SEEN IT FROM THE SCREEN. Prices
 * moved to Supabase, but this route went on calling the blob-store rollback,
 * which looked for `data/pricing/versions/<id>.json` — a file that has never
 * existed there. So the admin panel listed the versions (from Supabase) and
 * then answered "მითითებული ვერსია ვერ მოიძებნა." for every one of them, and
 * had the blob read ever succeeded it would have written a file no part of
 * the site reads: a rollback that reports success and changes no price.
 *
 * `rollback_price_version` (migration 0003) is what actually does it: it
 * copies the target version's rows into a NEW version and activates that, so
 * the history keeps growing forwards and nothing is rewritten in place.
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ dataset: string }> },
) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("pricing.publish");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { dataset } = await ctx.params;
  if (!isDataset(dataset)) {
    return NextResponse.json({ error: "უცნობი მონაცემთა ნაკრები." }, { status: 400 });
  }
  if (dataset !== "pricing") {
    // the same answer the publish route gives, for the same reason
    return NextResponse.json(
      {
        error:
          "მარაგისა და MTS/MTO-ს ვერსიები აღარ ინახება — ეს მონაცემები APEX-ის " +
          "ინტეგრაციიდან მოდის. ფასების დაბრუნება მუშაობს.",
      },
      { status: 501 },
    );
  }
  if (!ADMIN_DB_READY) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY არ არის კონფიგურირებული." },
      { status: 503 },
    );
  }

  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id) return NextResponse.json({ error: "ვერსია მითითებული არ არის." }, { status: 400 });

  try {
    await rollbackTo(id, gate.by);
    // prices are read through a cached path on every page; without this the
    // owner restores a version and the site keeps quoting the one before it
    refreshStorefront();
    const meta = await activeVersion();
    return NextResponse.json({ ok: true, meta: meta ? toVersionMeta(meta) : null });
  } catch (e) {
    return NextResponse.json(
      {
        error: e instanceof AdminDbError || e instanceof Error
          ? e.message : "დაბრუნება ვერ მოხერხდა.",
      },
      { status: 500 },
    );
  }
}
