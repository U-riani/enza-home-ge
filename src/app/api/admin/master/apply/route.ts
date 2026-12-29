import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requirePermission } from "@/lib/staff-admin";
import { ADMIN_CATALOGUE_TAG, AdminDbError } from "@/lib/admin-db";
import { applyBatch, getBatch } from "@/lib/master-import";
import { refreshStorefront } from "@/lib/revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Commits a staged Product Master batch. The database refuses a second apply. */
export async function POST(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("catalogue.import");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const origin=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
  if(origin!=="http://127.0.0.1:54321"&&origin!=="http://localhost:54321")return NextResponse.json({error:"ახალი იმპორტი მხოლოდ ლოკალურადაა დაშვებული."},{status:403});

  let body: { batchId?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }
  const batchId = String(body.batchId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(batchId)) {
    return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
  }

  try {
    const batch = await getBatch(batchId);
    if (!batch) return NextResponse.json({ error: "ჩატვირთვა ვერ მოიძებნა." }, { status: 404 });
    if (batch.status !== "STAGED") {
      return NextResponse.json({ error: "ეს ფაილი უკვე დადასტურებულია." }, { status: 409 });
    }
    if(batch.composition_import_plan?.length){
      const edit=await requirePermission("catalogue.edit");
      if(!edit.ok)return NextResponse.json({error:edit.error},{status:edit.status});
    }
    const result = await applyBatch(batchId, gate.by);
    // an import rewrites names, sizes and categories wholesale — the finder's
    // cached catalogue read has to go with it, or the owner confirms an upload
    // and the list still shows what it replaced
    revalidateTag(ADMIN_CATALOGUE_TAG, { expire: 0 });
    /**
     * 🔴 AND THE SHOP, which this route did not do until 2026-11-19.
     *
     * This is the one import that CREATES products, renames them and hides
     * them (`is_visible`). It cleared the panel's cache and nothing else, so
     * the owner would confirm an upload, see the new list in the panel, and
     * find the shop still showing the old names — for up to an hour, which is
     * how long a catalogue read stays cached. Every other write route in the
     * panel already refreshed the shop; this one, the one that changes the
     * most, did not.
     */
    refreshStorefront();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof AdminDbError ? err.message : "დადასტურება ვერ მოხერხდა.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
