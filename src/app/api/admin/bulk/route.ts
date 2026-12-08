import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { refreshStorefront } from "@/lib/revalidate";
import { requirePermission } from "@/lib/staff-admin";
import { ADMIN_CATALOGUE_TAG, AdminDbError, selectAdmin } from "@/lib/admin-db";
import { finderCatalogue, setAdminImage, setOverride } from "@/lib/products-admin";
import {
  activePriceRecords, publishPriceVersion, type PriceRecordIn,
} from "@/lib/pricing-publish";
import {
  applyOverrides, OVERRIDE_MAX, type BaseFields, type OverridableField,
} from "@/lib/overrides";
import { normaliseName, resolveRow, urlProblem, type Candidate } from "@/lib/photo-import";
import { changesFor, mergePrices, type BulkRow, type Current } from "@/lib/bulk-import";
import { inBatches, servesAnImage, PARALLEL } from "@/lib/photo-check";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The unified import: products, prices and photographs from one file
 * (owner's request, 2026-11-15).
 *
 * Three actions, and the third is separate for a reason that is the whole
 * safety of this feature:
 *
 *   · `check` resolves every row to a product, reads what that product has
 *     now, and reports exactly what would change. Writes nothing;
 *   · `apply` writes the TEXT and the PHOTOGRAPH, per product, through the
 *     same two calls the per-product screen makes — an override the next
 *     catalogue import cannot undo, and an audit row each;
 *   · `prices` publishes ONE price version for the whole file.
 *
 * 🔴 WHY PRICES CANNOT GO ROW BY ROW. `activate_price_version` flips which
 * version the storefront reads; it does not merge. A version built from the
 * file's 50 rows would leave the other ~1,100 priced products with no price
 * at all — the shop would look as if its prices had been deleted. So this
 * sends the ACTIVE prices with the file's rows laid over them, exactly as the
 * pricing screen's „partial" mode does, and the result is one version that
 * can be rolled back in one click.
 */

const CHUNK_MAX = 60;

type Resolved =
  | { state: "ready"; row: BulkRow; sku: string; name: string; changes: ReturnType<typeof changesFor> }
  | { state: "unchanged"; row: BulkRow; sku: string; name: string }
  | { state: "missing"; row: BulkRow; message: string }
  | { state: "ambiguous"; row: BulkRow; message: string }
  | { state: "unreachable"; row: BulkRow; sku: string; name: string; message: string };

const PRODUCT_COLUMNS =
  "sku,name_ka,subtitle_ka,description_ka,brand,material,colour_ka,size,"
  + "badge_ka,seo_title,seo_description,admin_overrides,admin_image_url";

/** What each of these products looks like right now, as the site shows it. */
async function currentFor(skus: string[]): Promise<Map<string, Current>> {
  const take = skus.filter(Boolean).slice(0, 200);
  if (take.length === 0) return new Map();
  const list = take.map((s) => `"${s.replace(/[",()]/g, "")}"`).join(",");
  const [rows, prices] = await Promise.all([
    selectAdmin<(BaseFields & {
      sku: string; admin_overrides: unknown; admin_image_url: string | null;
    })[]>(`products?select=${PRODUCT_COLUMNS}&sku=in.(${list})`),
    // honest-read-ok: a price that cannot be read shows as „no price now", and
    // the preview then offers to set one — which is what the file says anyway
    selectAdmin<{ sku: string; price: string; old_price: string | null }[]>(
      `v_active_prices?select=sku,price,old_price&sku=in.(${list})`,
    ).catch(() => []),
  ]);
  const priceOf = new Map(prices.map((p) => [p.sku, p]));

  const out = new Map<string, Current>();
  for (const row of rows) {
    const merged = applyOverrides(row as BaseFields, row.admin_overrides);
    const fields: Partial<Record<OverridableField, string>> = {};
    for (const [key, value] of Object.entries(merged)) {
      if (typeof value === "string") fields[key as OverridableField] = value;
    }
    const price = priceOf.get(row.sku);
    out.set(row.sku, {
      sku: row.sku,
      name: merged.name_ka ?? row.sku,
      fields,
      price: price ? Number(price.price) : null,
      oldPrice: price?.old_price ? Number(price.old_price) : null,
      photo: row.admin_image_url ?? "",
    });
  }
  return out;
}

export async function POST(req: Request) {
  // the same permission the product editor needs: this writes the same columns
  const gate = await requirePermission("catalogue.edit");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { action?: unknown; rows?: unknown; prices?: unknown; fileName?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }
  const action = String(body.action ?? "");

  // ------------------------------------------------------------------ check
  if (action === "check") {
    const rows = Array.isArray(body.rows) ? (body.rows as BulkRow[]).slice(0, CHUNK_MAX) : [];
    if (rows.length === 0) {
      return NextResponse.json({ error: "სტრიქონები არ გამოგზავნილა." }, { status: 400 });
    }

    let catalogue;
    try {
      catalogue = await finderCatalogue();
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof AdminDbError ? err.message : "კატალოგი ვერ წაიკითხა." },
        { status: 503 },
      );
    }
    const bySku = new Map<string, Candidate>();
    const byName = new Map<string, Candidate[]>();
    for (const p of catalogue.rows) {
      const c: Candidate = { sku: p.sku, name: p.name, current: null };
      bySku.set(p.sku, c);
      const key = normaliseName(p.name);
      byName.set(key, [...(byName.get(key) ?? []), c]);
    }

    // resolve first, then read only the products that resolved
    const first = rows.map((r) => ({
      row: r,
      hit: resolveRow(
        { row: r.row, sku: r.sku, name: r.name, url: r.photo || "https://x/y.jpg" },
        bySku, byName,
      ),
    }));
    const skus = first
      .map((f) => (f.hit.state === "ready" || f.hit.state === "unchanged"
        ? (f.hit as { sku: string }).sku : ""))
      .filter(Boolean);
    const now = await currentFor(skus);

    // every photograph in the chunk is fetched before anything is offered
    const photos = first.filter((f) => f.row.photo);
    const checked = await inBatches(photos, PARALLEL, async (f) => ({
      row: f.row.row,
      problem: urlProblem(f.row.photo) ?? await servesAnImage(f.row.photo),
    }));
    const badPhoto = new Map(checked.filter((c) => c.problem).map((c) => [c.row, c.problem!]));

    const results: Resolved[] = first.map(({ row, hit }) => {
      if (hit.state === "missing" || hit.state === "ambiguous") {
        return { state: hit.state, row, message: hit.message };
      }
      const sku = (hit as { sku: string }).sku;
      const state = now.get(sku);
      if (!state) return { state: "missing", row, message: "პროდუქტი ვერ წაიკითხა." };
      const problem = badPhoto.get(row.row);
      if (problem) {
        return { state: "unreachable", row, sku, name: state.name, message: problem };
      }
      const changes = changesFor(row, state);
      return changes.length === 0
        ? { state: "unchanged", row, sku, name: state.name }
        : { state: "ready", row, sku, name: state.name, changes };
    });

    return NextResponse.json({ ok: true, results });
  }

  // ------------------------------------------------------------------ apply
  if (action === "apply") {
    const rows = Array.isArray(body.rows)
      ? (body.rows as { sku: string; fields?: Record<string, string>; photo?: string }[])
        .slice(0, CHUNK_MAX)
      : [];
    let texts = 0;
    let photos = 0;
    const failures: { sku: string; message: string }[] = [];

    for (const r of rows) {
      const sku = String(r.sku ?? "").trim();
      if (!sku) continue;
      try {
        for (const [field, value] of Object.entries(r.fields ?? {})) {
          const text = String(value);
          /**
           * The same refusal the parser makes, repeated here because the
           * browser is not the authority: `cleanOverrideMap` drops a value
           * over `OVERRIDE_MAX` on READ, so storing one would report a change
           * that the site never shows.
           */
          if (text.length > OVERRIDE_MAX) {
            failures.push({ sku, message: `${field}: ${OVERRIDE_MAX} სიმბოლოზე გრძელია.` });
            continue;
          }
          await setOverride(sku, field as OverridableField, text, gate.by);
          texts += 1;
        }
        const photo = String(r.photo ?? "").trim();
        if (photo && !urlProblem(photo)) {
          await setAdminImage(sku, photo, gate.by);
          photos += 1;
        }
      } catch (err) {
        const raw = err instanceof Error ? err.message : "";
        failures.push({
          sku,
          message: raw.includes("PRODUCT_NOT_FOUND") ? "პროდუქტი ვერ მოიძებნა." : "ვერ შეინახა.",
        });
      }
    }
    if (texts > 0 || photos > 0) {
      refreshStorefront();
      revalidateTag(ADMIN_CATALOGUE_TAG, { expire: 0 });
    }
    return NextResponse.json({ ok: true, texts, photos, failures });
  }

  // ----------------------------------------------------------------- prices
  if (action === "prices") {
    const wanted = Array.isArray(body.prices)
      ? (body.prices as { sku: string; price: number; oldPrice: number | null }[])
      : [];
    if (wanted.length === 0) return NextResponse.json({ ok: true, published: 0, version: null });

    try {
      /**
       * The active list first, then the file laid over it. Publishing only
       * the file's rows would unprice every other product in the shop — see
       * the note at the top of this file.
       */
      const merged = mergePrices(await activePriceRecords(), wanted);
      const result = await publishPriceVersion(
        String(body.fileName ?? "bulk.xlsx").slice(0, 200),
        "partial",
        merged as PriceRecordIn[],
        gate.by,
      );
      refreshStorefront();
      revalidateTag(ADMIN_CATALOGUE_TAG, { expire: 0 });
      return NextResponse.json({
        ok: true,
        published: wanted.length,
        // how many products kept the price they already had
        kept: Math.max(0, result.rowsPublished - wanted.length),
        version: result.versionId,
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof AdminDbError ? err.message : "ფასები ვერ გამოქვეყნდა." },
        { status: 503 },
      );
    }
  }

  return NextResponse.json({ error: "უცნობი ქმედება." }, { status: 400 });
}
