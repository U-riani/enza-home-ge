import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { refreshStorefront } from "@/lib/revalidate";
import { requirePermission } from "@/lib/staff-admin";
import { ADMIN_CATALOGUE_TAG, AdminDbError } from "@/lib/admin-db";
import {
  applyVariantGroup, autogroupVariants, clearVariantGroup, setVariantGroup,
  sizedProducts, VARIANT_GROUP_MAX,
} from "@/lib/products-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Confirms one suggested size family (owner's item 5).
 *
 * The suggestion screen offers only families whose sizes are all different;
 * this route re-checks that rather than trusting the browser, because the only
 * thing standing between a customer and a size list that says „100x200" three
 * times is this check. The products themselves are read again here — a screen
 * left open since the morning may be proposing a size that has changed since.
 */
export async function POST(req: Request) {
  const gate = await requirePermission("catalogue.edit");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: { group?: unknown; skus?: unknown; action?: unknown; sku?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const done = (payload: Record<string, unknown>) => {
    refreshStorefront();
    revalidateTag(ADMIN_CATALOGUE_TAG, { expire: 0 });
    return NextResponse.json({ ok: true, ...payload });
  };

  /**
   * Managing a family by hand (owner's request, 2026-11-14): attaching a
   * fifth size to a group of four, taking one out, and running the automatic
   * grouping again after an import.
   *
   * `attach` deliberately does NOT require the product to have a size. The
   * owner's own case is a family split by colour, and refusing a product
   * without a size would make the button useless on exactly those. What the
   * screen does instead is SHOW which members the pickers cannot single out,
   * because nothing is hidden: `variantCards` keeps a twin as its own card.
   */
  const action = String(body.action ?? "");
  if (action === "attach" || action === "detach" || action === "autogroup") {
    try {
      if (action === "autogroup") {
        const dry = body.sku === "dry";
        const result = await autogroupVariants(gate.by, dry);
        return dry
          ? NextResponse.json({ ok: true, ...result })
          : done({ ...result });
      }
      const sku = String(body.sku ?? "").trim();
      if (!sku) return NextResponse.json({ error: "SKU სავალდებულოა." }, { status: 400 });

      if (action === "detach") {
        await clearVariantGroup(sku, gate.by);
        return done({ detached: sku });
      }
      const key = String(body.group ?? "").replace(/\s+/g, " ").trim();
      if (key.length < 2 || key.length > VARIANT_GROUP_MAX) {
        return NextResponse.json({ error: "ჯგუფის გასაღები არასწორია." }, { status: 400 });
      }
      await setVariantGroup(sku, key, gate.by);
      return done({ attached: sku });
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      if (raw.includes("PRODUCT_NOT_FOUND")) {
        return NextResponse.json({ error: "ასეთი SKU ვერ მოიძებნა." }, { status: 404 });
      }
      if (raw.includes("GROUP_TOO_SHORT")) {
        return NextResponse.json({ error: "ჯგუფის გასაღები ძალიან მოკლეა." }, { status: 400 });
      }
      return NextResponse.json(
        { error: err instanceof AdminDbError ? err.message : "ვერ შეინახა." },
        { status: 503 },
      );
    }
  }

  const group = String(body.group ?? "").replace(/\s+/g, " ").trim();
  if (group.length < 2 || group.length > VARIANT_GROUP_MAX) {
    return NextResponse.json({ error: "ჯგუფის გასაღები არასწორია." }, { status: 400 });
  }
  const skus = Array.isArray(body.skus)
    ? body.skus.map((s) => String(s).trim()).filter(Boolean)
    : [];
  if (skus.length < 2) {
    return NextResponse.json({ error: "ჯგუფში ორი პროდუქტი მაინც უნდა იყოს." }, { status: 400 });
  }

  try {
    const all = await sizedProducts();
    const mine = all.filter((p) => skus.includes(p.sku));
    if (mine.length !== skus.length) {
      // a product without a size would join the family and show no option
      return NextResponse.json(
        { error: "ყველა პროდუქტს ზომა უნდა ჰქონდეს." }, { status: 400 },
      );
    }
    const sizes = new Set(mine.map((p) => p.size));
    if (sizes.size !== mine.length) {
      return NextResponse.json(
        { error: "ზომა ორჯერ მეორდება — ეს ჯგუფი ზომებით არ იყოფა." }, { status: 400 },
      );
    }
    const written = await applyVariantGroup(group, skus, gate.by);
    return done({ written });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof AdminDbError ? err.message : "ვერ შეინახა." },
      { status: 503 },
    );
  }
}
