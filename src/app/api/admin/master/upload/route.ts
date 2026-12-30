import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { groupMasterRows } from "@/lib/import/master-compositions";
import { MasterFieldError } from "@/lib/import/master-import-errors";
import { AdminDbError } from "@/lib/admin-db";
import { cancelBatch, createBatch, previewBatch, stageRows, type MasterRow } from "@/lib/master-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Stages an uploaded Product Master file and returns the preview.
 *
 * Nothing in the catalogue changes here — §9 asks for validation and a preview
 * before the commit, and this is the first half. The admin sees what would be
 * created, updated, skipped or rejected, and applies it separately.
 *
 * Behind `middleware.ts`'s admin password.
 */
export async function POST(req: Request) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("catalogue.import");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const origin=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
  if(origin!=="http://127.0.0.1:54321"&&origin!=="http://localhost:54321")return NextResponse.json({error:"ახალი იმპორტი მხოლოდ ლოკალურადაა დაშვებული."},{status:403});

  let body: { fileName?: string; mode?: string; rows?: MasterRow[]; createOnly?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const rows = Array.isArray(body?.rows) ? body.rows : [];
  if (rows.length === 0) {
    return NextResponse.json({ error: "ფაილში ვერცერთი სტრიქონი ვერ წავიკითხე." }, { status: 400 });
  }
  if (rows.length > 20000) {
    return NextResponse.json({ error: "ფაილი ძალიან დიდია (20,000 სტრიქონზე მეტი)." }, { status: 413 });
  }

  let products;
  try {
    products=groupMasterRows(rows);
  } catch(err) {
    return NextResponse.json({error:err instanceof Error?err.message:"არასწორი შაბლონი.",...(err instanceof MasterFieldError?{issue:{rowNumber:err.rowNumber,field:err.field,reason:err.reason}}:{})},{status:400});
  }
  if(products.some(p=>p.components.length||p.secondaryCode)){
    const edit=await requirePermission("catalogue.edit");
    if(!edit.ok)return NextResponse.json({error:edit.error},{status:edit.status});
  }
  let batchId: string | undefined;
  try {
    batchId = await createBatch(
      body.fileName ?? "upload.xlsx",
      gate.by,
      body.mode === "full" ? "full" : "partial",
    );
    await stageRows(batchId, products);
    const counts = await previewBatch(batchId);
    if(body.createOnly===true&&(counts.created!==products.length||counts.invalid||counts.duplicate||counts.updated||counts.unchanged)){
      await cancelBatch(batchId);
      return NextResponse.json({error:"ხელით დამატება მხოლოდ ახალ ვარიანტებს ქმნის. არსებული შტრიხკოდისთვის გახსენით პროდუქტის რედაქტორი; გადაამოწმეთ შევსებული ველები."},{status:409});
    }
    return NextResponse.json({ batchId, counts });
  } catch (err) {
    if(batchId)await cancelBatch(batchId).catch(()=>{});
    const message = err instanceof AdminDbError ? err.message : "ატვირთვა ვერ მოხერხდა.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
