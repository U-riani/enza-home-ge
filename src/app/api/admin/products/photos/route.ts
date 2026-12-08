import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { refreshStorefront } from "@/lib/revalidate";
import { requirePermission } from "@/lib/staff-admin";
import { ADMIN_CATALOGUE_TAG, AdminDbError } from "@/lib/admin-db";
import {
  currentAdminImages, finderCatalogue, setAdminImage,
} from "@/lib/products-admin";
import {
  normaliseName, resolveRow, urlProblem,
  type Candidate, type PhotoRow, type Resolution,
} from "@/lib/photo-import";
import { inBatches, servesAnImage, PARALLEL } from "@/lib/photo-check";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Bulk product photographs from a spreadsheet (owner's request, 2026-11-14).
 *
 * Two actions, deliberately separate:
 *
 *   · `check` resolves rows to products and FETCHES every address to see what
 *     it actually serves. Writes nothing;
 *   · `apply` writes `products.admin_image_url` for the rows the owner
 *     confirmed.
 *
 * The browser sends them in chunks. A file of 400 rows is 400 outbound
 * fetches, and one request that tried to do all of them would hit the 60
 * second ceiling and leave the owner with „it failed" and no idea how much of
 * it had been written. Chunks of 50 finish in seconds, report per row, and a
 * chunk that fails loses only itself.
 */

const CHUNK_MAX = 60;

export async function POST(req: Request) {
  const gate = await requirePermission("catalogue.edit");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { action?: unknown; rows?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const action = String(body.action ?? "");
  const rows = Array.isArray(body.rows) ? (body.rows as PhotoRow[]).slice(0, CHUNK_MAX) : [];
  if (rows.length === 0) {
    return NextResponse.json({ error: "სტრიქონები არ გამოგზავნილა." }, { status: 400 });
  }

  // ------------------------------------------------------------------ check
  if (action === "check") {
    let catalogue;
    try {
      catalogue = await finderCatalogue();
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof AdminDbError ? err.message : "კატალოგი ვერ წაიკითხა." },
        { status: 503 },
      );
    }
    /**
     * The index is built from the catalogue read the finder already caches, so
     * a 400-row file costs one catalogue read per chunk at worst and usually
     * none — and the names are the MERGED ones, so a product renamed in the
     * panel is found by its new name, which is the name the owner is looking
     * at when they write the file.
     */
    const bySku = new Map<string, Candidate>();
    const byName = new Map<string, Candidate[]>();
    for (const p of catalogue.rows) {
      const c: Candidate = { sku: p.sku, name: p.name, current: null };
      bySku.set(p.sku, c);
      const key = normaliseName(p.name);
      byName.set(key, [...(byName.get(key) ?? []), c]);
    }

    /**
     * The photographs these products already have, so a row that would write
     * the same address again is reported as „უცვლელი" and never fetched.
     * honest-read-ok: if it fails, every row is simply treated as a change —
     * the import still works, it just promises more than it does.
     */
    const firstPass = rows.map((r) => resolveRow(r, bySku, byName));
    const touched = firstPass
      .filter((r) => r.state === "ready" || r.state === "unchanged")
      .map((r) => (r as { sku: string }).sku);
    const current = await currentAdminImages(touched).catch(() => new Map<string, string | null>());
    for (const [sku, url] of current) {
      const c = bySku.get(sku);
      if (c) c.current = url;
    }

    const resolved: Resolution[] = rows.map((r) => resolveRow(r, bySku, byName));
    const toFetch = resolved.filter((r) => r.state === "ready");
    const checks = await inBatches(toFetch, PARALLEL, async (r) => ({
      sku: (r as Extract<Resolution, { state: "ready" }>).sku,
      problem: urlProblem(r.row.url) ?? await servesAnImage(r.row.url),
    }));
    const failed = new Map(checks.filter((c) => c.problem).map((c) => [c.sku, c.problem!]));

    return NextResponse.json({
      ok: true,
      results: resolved.map((r) => {
        if (r.state !== "ready") return r;
        const problem = failed.get(r.sku);
        return problem
          ? { state: "unreachable" as const, row: r.row, sku: r.sku, name: r.name, message: problem }
          : r;
      }),
    });
  }

  // ------------------------------------------------------------------ apply
  if (action === "apply") {
    const written: string[] = [];
    const failures: { sku: string; message: string }[] = [];
    for (const r of rows as unknown as { sku?: string; url?: string }[]) {
      const sku = String(r.sku ?? "").trim();
      const url = String(r.url ?? "").trim();
      const bad = urlProblem(url);
      if (!sku || bad) {
        failures.push({ sku: sku || "—", message: bad ?? "SKU არ არის." });
        continue;
      }
      try {
        // the same write the per-product screen makes: an override that the
        // next Excel catalogue import cannot undo, audited per product
        await setAdminImage(sku, url, gate.by);
        written.push(sku);
      } catch (err) {
        const raw = err instanceof Error ? err.message : "";
        failures.push({
          sku,
          message: raw.includes("PRODUCT_NOT_FOUND") ? "პროდუქტი ვერ მოიძებნა." : "ვერ შეინახა.",
        });
      }
    }
    if (written.length > 0) {
      refreshStorefront();
      revalidateTag(ADMIN_CATALOGUE_TAG, { expire: 0 });
    }
    return NextResponse.json({ ok: true, written: written.length, failures });
  }

  return NextResponse.json({ error: "უცნობი ქმედება." }, { status: 400 });
}
