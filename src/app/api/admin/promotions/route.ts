import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { refreshStorefront } from "@/lib/revalidate";
import { AdminDbError } from "@/lib/admin-db";
import { savePromotion, saveSetting } from "@/lib/promotions-admin";
import { validateSetting } from "@/lib/settings-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Saves a campaign, or one website setting (§6). */
export async function POST(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("promotions.write");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }
  const by = gate.by;

  try {
    if (body.setting) {
      const key = String(body.setting);
      // a figure stays a figure: `delivery.fee` is read back as numeric inside
      // `place_order`, so a word saved there would take the checkout down
      const checked = validateSetting(key, body.value);
      if (!checked.ok) {
        return NextResponse.json({ error: checked.error }, { status: 400 });
      }
      await saveSetting(key, checked.value, by);
      // the cart, the checkout and the prose all read this; regenerate rather
      // than leave the site quoting the old figure for the cache window
      refreshStorefront();
      return NextResponse.json({ ok: true });
    }

    const title = String(body.title_ka ?? "").trim();
    if (title.length < 2) {
      return NextResponse.json({ error: "სათაური სავალდებულოა." }, { status: 400 });
    }
    const percent = String(body.discount_percent ?? "").trim();
    const amount = String(body.discount_amount ?? "").trim();
    if (percent && amount) {
      return NextResponse.json(
        { error: "აირჩიეთ ან პროცენტი, ან თანხა — ორივე ერთად არ შეიძლება." },
        { status: 400 },
      );
    }

    const id = await savePromotion(
      {
        id: body.id ?? null,
        code: body.code ?? null,
        title_ka: title,
        body_ka: body.body_ka ?? null,
        discount_percent: percent || null,
        discount_amount: amount || null,
        is_active: Boolean(body.is_active),
        starts_at: body.starts_at || null,
        ends_at: body.ends_at || null,
        placements: Array.isArray(body.placements) ? body.placements : [],
      },
      by,
    );
    refreshStorefront();
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    const msg = err instanceof AdminDbError ? err.message : "ვერ შეინახა.";
    // the database's own CHECK messages are the honest explanation here
    return NextResponse.json({ error: msg }, { status: 503 });
  }
}
