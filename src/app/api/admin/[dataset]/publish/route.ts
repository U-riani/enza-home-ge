import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { refreshStorefront } from "@/lib/revalidate";
import type { ImportMode } from "@/lib/datasets";
import { isDataset } from "@/lib/datasets";
import { validateRecords } from "@/lib/import/validate";
import { AdminDbError, ADMIN_DB_READY } from "@/lib/admin-db";
import {
  activePriceRecords, activeVersion, catalogueSkus, priceHistory, publishPriceVersion,
  toVersionMeta, type PriceRecordIn,
} from "@/lib/pricing-publish";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Publishes a new price list.
 *
 * Two things changed here, and both were broken:
 *
 *   · The destination. This wrote to Vercel Blob, whose token no longer exists
 *     in production — every upload answered 503. Prices now go to Supabase,
 *     where the storefront actually reads them.
 *
 *   · What counts as a known SKU. The check ran against the 600 products
 *     compiled into `src/data/products.ts`, so a price for any of the other
 *     3,755 products in the catalogue was rejected as "not in the catalogue".
 *     It now asks the database.
 *
 * Stock and MTS/MTO uploads are not reimplemented on purpose: APEX becomes the
 * source for both (§3.1, §17), and rebuilding them here would be thrown away.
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
    return NextResponse.json(
      {
        error:
          "მარაგისა და MTS/MTO-ს ატვირთვა გაჩერებულია — ეს მონაცემები APEX-ის " +
          "ინტეგრაციიდან მოვა. ფასების ატვირთვა მუშაობს.",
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

  let body: { fileName?: string; mode?: ImportMode; records?: unknown[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "მოთხოვნა არ იკითხება." }, { status: 400 });
  }

  const mode: ImportMode = body.mode === "full" ? "full" : "partial";
  const fileName = String(body.fileName ?? "").slice(0, 200) || "unknown.xlsx";

  let known: Set<string>;
  try {
    known = new Set((await catalogueSkus()).keys());
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof AdminDbError ? e.message : "კატალოგი ვერ წაიკითხა." },
      { status: 503 },
    );
  }

  const check = validateRecords(dataset, body.records ?? [], known);
  if (!check.ok) {
    // nothing is written: the active version stays exactly as it was
    return NextResponse.json({ error: check.error, details: check.details }, { status: 422 });
  }

  try {
    const result = await publishPriceVersion(
      fileName,
      mode,
      check.records as PriceRecordIn[],
      gate.by,
    );
    // static pages are regenerated so the new figures appear without a deploy
    refreshStorefront();
    const meta = await activeVersion();
    return NextResponse.json({
      ok: true,
      ...result,
      meta: meta ? toVersionMeta(meta) : null,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof AdminDbError ? e.message : "შენახვა ვერ მოხერხდა." },
      { status: 503 },
    );
  }
}

/**
 * The active version. `?records=1` also returns its rows, which the admin
 * screen needs so a preview can show the real "old price" next to the new one.
 */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ dataset: string }> },
) {
  const gate = await requirePermission("pricing.view");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  const { dataset } = await ctx.params;
  if (!isDataset(dataset)) {
    return NextResponse.json({ error: "უცნობი მონაცემთა ნაკრები." }, { status: 400 });
  }
  if (dataset !== "pricing") {
    return NextResponse.json({ meta: null, count: 0, records: [] });
  }
  try {
    const meta = await activeVersion();
    const wantRecords = new URL(req.url).searchParams.get("records") === "1";
    const records = wantRecords ? await activePriceRecords() : [];
    return NextResponse.json({
      meta: meta ? toVersionMeta(meta) : null,
      count: meta?.rows_published ?? 0,
      history: (await priceHistory(10)).map(toVersionMeta),
      ...(wantRecords ? { records } : {}),
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof AdminDbError ? e.message : "წაკითხვა ვერ მოხერხდა." },
      { status: 503 },
    );
  }
}
