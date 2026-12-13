import { NextResponse } from "next/server";
import { rpcAdmin } from "@/lib/admin-db";
import { requirePermission } from "@/lib/staff-admin";
import { getDraft, saveDraft, searchErpItems, isErpGroupField, searchErpGroup } from "@/modules/catalogue/component-repository";
import { validateComponents } from "@/modules/catalogue/components";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const valid = (v: unknown): v is string => typeof v === "string" && !!v.trim() && v.length <= 200;
const invalid = () => NextResponse.json({ error: "არასწორი მონაცემები." }, { status: 400 });
export async function GET(req: Request) {
  const gate = await requirePermission("catalogue.edit");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  const params = new URL(req.url).searchParams;
  try {
    if (params.has("query")) {
      const query = params.get("query");
      if (!valid(query)) return invalid();
      const field = params.get("field");
      if (field !== null) {
        if (!isErpGroupField(field)) return invalid();
        return NextResponse.json({ items: await searchErpGroup(field, query.trim()) });
      }
      return NextResponse.json({ items: await searchErpItems(query.trim()) });
    }
    const sku = params.get("sku");
    if (!valid(sku)) return invalid();
    if (params.get("preview") === "true") {
      const preview = await rpcAdmin("preview_component_stock", {p_sku: sku});
      return NextResponse.json({preview});
    }
    const draft = await getDraft(sku);
    return draft ? NextResponse.json({ draft }) : NextResponse.json({error:"პროდუქტი ვერ მოიძებნა."},{status:404});
  } catch (err) {
    console.error("[erp-mapping] read failed", err);
    return NextResponse.json({ error: "ERP მონახაზის წაკითხვა ვერ მოხერხდა. შეამოწმეთ მიგრაცია 0046." }, { status: 503 });
  }
}
export async function POST(req: Request) {
  const gate = await requirePermission("catalogue.edit");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  let body: { sku?: unknown; revision?: unknown; components?: unknown };
  try { body = await req.json(); } catch { return invalid(); }
  if (!body || !valid(body.sku) || typeof body.revision !== "number" ||
      !Number.isSafeInteger(body.revision) || body.revision < 0 || body.revision >= 2147483647) return invalid();
  try {
    const components = validateComponents(body.components);
    return NextResponse.json({ draft: await saveDraft(body.sku, body.revision, components, gate.by) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("INVALID_MAPPING")) return invalid();
    if (message.includes("MAPPING_CONFLICT")) return NextResponse.json({ error:"მონახაზი შეიცვალა. განაახლეთ და თავიდან შეამოწმეთ." }, { status: 409 });
    if (message.includes("PRODUCT_NOT_FOUND")) return NextResponse.json({ error:"პროდუქტი ვერ მოიძებნა." }, { status: 404 });
    console.error("[erp-mapping] write failed", err);
    return NextResponse.json({ error: "მონახაზი ვერ შეინახა." }, { status: 503 });
  }
}
