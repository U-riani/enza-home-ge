"use client";

import Link from "next/link";
import { ManualProductForm, type ManualSeed } from "./ManualProductForm";
import { ImportSteps, ImportDropzone } from "./ui/imports";
import { AdminAlert } from "./ui/primitives";
import { useState } from "react";
import { formatNumber } from "@/lib/format";
import { useRouter } from "next/navigation";
import { readNamedWorkbook } from "@/lib/import/readWorkbook";
import { parseProductFamilyWorkbook } from "@/lib/import/product-family-workbook";
import { groupMasterRows } from "@/lib/import/master-compositions";
import { MasterFieldError, locateMasterError, databaseImportMessage, masterRowReference, previewRowMessage } from "@/lib/import/master-import-errors";
import type { CompositionPlanItem } from "@/lib/import/master-compositions";
import {
  MASTER_FIELDS,
  type MasterField, type MasterSheetParse,
} from "@/lib/import/productMaster";

type Counts = {
  total: number; created: number; updated: number;
  unchanged: number; invalid: number; duplicate: number;
  compositions?: CompositionPlanItem[];
  media?: {matched_products:number;images:number;missing_products:number;extra_images:number;sample:{sku:string;barcode?:string;status:string;images:number;paths:string[];has_gallery:boolean;extra:number}[]};
};

type Staged = {
  batchId: string;
  counts: Counts;
  parse: MasterSheetParse;
  fileName: string;
};

type ProblemRow = {
  row_number: number; sku: string | null; barcode: string | null; name_ka: string | null;
  status: string | null; message: string | null;
};

/**
 * Upload → preview → apply, as §9 asks.
 *
 * The file is parsed here (the browser already loads SheetJS for the price
 * list), staged in the database, and classified there. What the admin approves
 * is therefore the classification of the very rows that will be written — not
 * a guess made before the upload.
 */
export function ProductMasterImport({ manual, categories = [], seed }: { manual?: boolean; categories?: {slug:string;label:string}[]; seed?:ManualSeed; apexMapped?:number;apexTotal?:number;coverageKnown?:boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [staged, setStaged] = useState<Staged | null>(null);
  const [problemReadFailed,setProblemReadFailed]=useState(false);
  const [problems, setProblems] = useState<ProblemRow[]>([]);
  const [applied, setApplied] = useState<{ created: number; updated: number; images_attached: number; drafts_saved: number } | null>(null);

  const [manualVersion,setManualVersion]=useState(0);
  const stage = async (load:()=>Promise<MasterSheetParse>, fileName:string, createOnly=false) => {
    if (busy || staged) return;
    setBusy(manual?"მონაცემები მოწმდება…":"ფაილი იკითხება…");
    setError(null);
    setApplied(null);
    setProblems([]);setProblemReadFailed(false);
    try {
      const parse = await load();
      if (parse.missingRequired) {
        setError(parse.error ?? "შტრიხკოდის სვეტი ვერ მოიძებნა — გამოიყენეთ ახალი შაბლონი (Barcode / შტრიხკოდი).");
        setBusy(null);
        return;
      }
      if (parse.rows.length === 0) {
        setError(parse.skipped>0?"იმპორტისთვის მონაცემები არ არის — ნიმუშის (EXAMPLE-) ან ცარიელი სტრიქონები გამოტოვებულია. შეცვალეთ ნიმუშის კოდები რეალური კოდებით, ან ჩამოტვირთეთ ლოკალური სატესტო ფაილი.":"ფაილში მონაცემების სტრიქონები არ არის — შეავსეთ შაბლონი.");
        setBusy(null);
        return;
      }

      // Preflight with the same validator the server uses. Keep physical
      // workbook coordinates in this browser; the API still validates again.
      try { groupMasterRows(parse.rows); }
      catch(e){if(e instanceof MasterFieldError)throw Error(locateMasterError(parse,e.rowNumber,e.field,e.reason));throw e;}
      setBusy(`${parse.rows.length} სტრიქონი იტვირთება…`);
      const res = await fetch("/api/admin/master/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName, mode: "partial", rows: parse.rows, createOnly }),
      });
      const data = (await res.json()) as { batchId?: string; counts?: Counts; error?: string; issue?: {rowNumber:number;field:MasterField;reason:string} };
      if (!res.ok || !data.batchId || !data.counts) {
        setError(data.issue?locateMasterError(parse,data.issue.rowNumber,data.issue.field,data.issue.reason):databaseImportMessage(data.error??"ატვირთვა ვერ მოხერხდა.",parse));
        setBusy(null);
        return;
      }
      setStaged({ batchId: data.batchId, counts: data.counts, parse, fileName });

      setProblemReadFailed(true);
      const problemResponse = await fetch(`/api/admin/master/rows?batchId=${data.batchId}`);
      const probs = await problemResponse.json();
      if (!problemResponse.ok || !Array.isArray(probs.rows)) throw new Error(probs.error ?? "პრობლემური სტრიქონები ვერ ჩაიტვირთა.");
      setProblems(probs.rows);setProblemReadFailed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ფაილი ვერ წაიკითხა.");
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!staged || busy || problemReadFailed || (manual&&staged.counts.created!==staged.counts.total)) return;
    setBusy("ინახება…");
    setError(null);
    try {
      const res = await fetch("/api/admin/master/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: staged.batchId }),
      });
      const data = (await res.json()) as { ok?: boolean; created?: number; updated?: number; images_attached?: number; drafts_saved?: number; error?: string };
      if (!res.ok || !data.ok) {
        setError(databaseImportMessage(data.error??"დადასტურება ვერ მოხერხდა.",staged.parse));
        return;
      }
      setApplied({ created: data.created ?? 0, updated: data.updated ?? 0, images_attached: data.images_attached??0, drafts_saved: data.drafts_saved??0 });
      setStaged(null);
      if(manual)setManualVersion(v=>v+1);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "დადასტურების შედეგი ვერ წავიკითხეთ. გადაამოწმეთ იმპორტის ისტორია.");
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!staged) return;
    setBusy("უქმდება…");setError(null);
    try {
      const res=await fetch("/api/admin/master/cancel",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({batchId:staged.batchId})});
      const data=await res.json();
      if(!res.ok||!data.ok)throw new Error(data.error??"გაუქმება ვერ მოხერხდა.");
      setStaged(null);setProblems([]);router.refresh();
    }catch(e){setError(e instanceof Error?e.message:"გაუქმება ვერ მოხერხდა.");}
    finally{setBusy(null);}

  };

  const willChange = staged ? staged.counts.created + staged.counts.updated : 0;
  const imagesToAttach=staged?.counts.media?.images??0;
  const draftChanges=staged?.counts.compositions?.filter(c=>c.changed).length??0;
  const canApply=(willChange>0||imagesToAttach>0||draftChanges>0)&&(!manual||!!staged&&staged.counts.created===staged.counts.total);

  return (
    <div className="space-y-6">
      {!manual&&<ImportSteps step={applied?4:busy==="ინახება…"?3:staged?2:1}/>}
      {manual?<div hidden={Boolean(staged)}><ManualProductForm key={manualVersion} categories={categories} seed={seed} disabled={Boolean(busy)||Boolean(staged)} onPreview={parse=>void stage(async()=>parse,"ხელით დამატება",true)}/></div>:!staged&&<ImportDropzone onFile={file=>stage(async()=>parseProductFamilyWorkbook(await readNamedWorkbook(file)),file.name)} disabled={Boolean(busy)} progress={busy}/>}
      {staged&&busy&&<p role="status" className="ad-hint">{busy}</p>}
      {error&&<AdminAlert tone="danger"><div className="break-words whitespace-pre-wrap">{error}</div></AdminAlert>}
      {staged&&problemReadFailed&&!busy&&<AdminAlert tone="warning">შემოწმების დეტალები ვერ ჩაიტვირთა. გააუქმეთ იმპორტი და ატვირთეთ ფაილი ხელახლა.</AdminAlert>}
      {applied && (
        <div className="ad-alert ad-alert-success">
          <p className="font-medium">ჩატვირთვა დასრულდა.</p>
          <p className="mt-1 font-light text-black/70">
            განახლდა {applied.updated}, დაემატა {applied.created} (ახალი პროდუქტი იქმნება
            დამალული — შეამოწმეთ შემადგენლობა, ფოტოები და ფასი). მიება {applied.images_attached} ფოტო. შეინახა {applied.drafts_saved} ERP შემადგენლობის მონახაზი.
          </p>
          <Link href="/admin/products?sort=created-desc" className="ad-button ad-button-secondary mt-3">პროდუქტების ნახვა</Link>
        </div>
      )}

      {staged && (
        <div className="space-y-4">
          <div className="ad-card">
            <div className="border-b border-line bg-surface px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.04em]">
              პრევიუ — {staged.fileName}
            </div>
            <div className="ad-import-stats">
              <Stat label="სულ" value={staged.counts.total} />
              <Stat label="დაემატება" value={staged.counts.created} tone="good" />
              <Stat label="განახლდება" value={staged.counts.updated} tone="good" />
              <Stat label="უცვლელი" value={staged.counts.unchanged} />
              <Stat label="დუბლიკატი" value={staged.counts.duplicate} tone={staged.counts.duplicate ? "warn" : undefined} />
              <Stat label="შეცდომა" value={staged.counts.invalid} tone={staged.counts.invalid ? "bad" : undefined} />
            </div>
          </div>

          {!manual&&<details className="ad-card">
            <summary className="cursor-pointer text-[12px] font-semibold">ამოცნობილი სვეტები</summary>
            <ul className="mt-2 grid gap-x-6 gap-y-1 text-[12px] font-light sm:grid-cols-2">
              {(Object.keys(MASTER_FIELDS) as MasterField[]).map((f) => (
                <li key={f} className={staged.parse.mapping[f] ? "" : "text-black/55"}>
                  {f}
                  {staged.parse.mapping[f] ? (
                    <span className="text-black/60"> ← {staged.parse.mapping[f]}</span>
                  ) : (
                    <span> — არ არის</span>
                  )}
                </li>
              ))}
            </ul>
          </details>}

          {!!staged.counts.compositions?.length && (
            <div className="ad-card space-y-3">
              <p className="font-semibold text-[13px]">ERP შემადგენლობები — {staged.counts.compositions.length} პროდუქტი</p>{staged.counts.compositions.some(c=>c.source==="secondary")&&<AdminAlert tone="warning">დამატებითი კოდით მოძიებულ ყველა კომპონენტზე ნაგულისხმევი რაოდენობაა 1. გადაამოწმეთ სია და რაოდენობები. სხვა რაოდენობისთვის გამოიყენეთ კომპონენტის შტრიხკოდი და საჭირო რაოდენობა ან ხელით დამატება.</AdminAlert>}
              <p className="ad-hint">ეს არის სრული მონახაზი, არა ავტომატური დამტკიცება. არსებული მონახაზის ცვლილება ნაჩვენებია ქვემოთ; დამტკიცებული ვერსია უცვლელი დარჩება.</p>
              <div className="ad-table-frame overflow-auto max-h-[420px]">
                <table className="ad-table"><thead><tr><th>პროდუქტის შტრიხკოდი / არტიკული</th><th>არსებული მონახაზი</th><th>შემოთავაზებული კომპონენტები</th><th>მდგომარეობა</th></tr></thead>
                <tbody>{staged.counts.compositions.map(c=><tr key={c.barcode}><td>{c.barcode}<div className="ad-hint">{c.secondary_code?`Secondary Code: ${c.secondary_code}`:c.artic??"—"}</div>{c.source==="secondary"&&<div className="ad-hint">ERP ჯგუფიდან · რაოდენობა 1</div>}</td><td>{c.before?.components.length?c.before.components.map(x=><div key={x.erp_id}>{x.barcode??"—"} · {x.name} × {x.required_quantity}</div>):"—"}</td><td>{c.components.map(x=><div key={x.erp_id}>{x.barcode} · {x.name} × {x.required_quantity}<div className="ad-hint">ERP არტიკული: {x.internal_code??"—"}</div></div>)}</td><td>{c.changed?"შეინახება მონახაზი":"უცვლელი"}</td></tr>)}</tbody></table>
              </div>
            </div>
          )}
          {staged.counts.media && (
            <div className="ad-card space-y-3">
              <p className="font-semibold text-[13px]">ფოტოების ავტომატური მიბმა — Supabase Storage</p>
              <p className="text-[12px]">შტრიხკოდის მიხედვით დაემატება {staged.counts.media.images} ფოტო {staged.counts.media.matched_products} პროდუქტს. ფოტოების გარეშე დარჩება {staged.counts.media.missing_products} პროდუქტი. არსებული გალერეა შენარჩუნდება — ახალი ფოტოები დაემატება ბოლოში.</p>
              {staged.counts.media.extra_images>0&&<AdminAlert tone="warning">{staged.counts.media.extra_images} ფოტო გამოტოვებულია (მაქსიმუმ 12 ახალი ფოტო თითო პროდუქტზე ერთ იმპორტში).</AdminAlert>}
              <div className="ad-table-frame overflow-x-auto max-h-[300px]"><table className="ad-table"><thead><tr><th>შტრიხკოდი</th><th>ახალი ფოტოები</th><th>გალერეა</th></tr></thead><tbody>
                {staged.counts.media.sample.map(r=><tr key={r.sku}><td>{r.barcode ?? "—"}</td><td>{r.images}{r.paths.length>0&&<details><summary className="cursor-pointer text-[11px]">ფაილები</summary>{r.paths.map(p=><div className="break-all text-[11px]" key={p}>{p}</div>)}</details>}</td><td>{r.has_gallery?"არსებული შენარჩუნდება":r.images?"ახალი გალერეა":"ფოტო არ არის"}{r.extra>0?" · გამოტოვებული: "+r.extra:""}</td></tr>)}
              </tbody></table></div>
              <p className="ad-hint">ნაჩვენებია მაქსიმუმ 100 პროდუქტი. ფოტოები ემატება მხოლოდ დადასტურების შემდეგ.</p>
            </div>
          )}
          {problems.length > 0 && (
            <div className="border border-line">
              <div className="border-b border-line bg-surface px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.04em]">
                ყურადღება — {problems.length} სტრიქონი
              </div>
              <ul className="max-h-[300px] divide-y divide-line overflow-y-auto text-[12px]">
                {problems.map((p) => (
                  <li key={p.row_number} className="flex gap-3 px-4 py-2">
                    <span className="min-w-[100px] shrink-0 text-black/55">{masterRowReference(staged.parse,p.row_number)}</span>
                    <span className="w-32 shrink-0 font-medium">{p.barcode ?? "—"}</span>
                    <span className="font-light text-black/70">{previewRowMessage(staged.parse,p.row_number,p.message)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => void apply()}
              disabled={Boolean(busy) || !canApply || problemReadFailed}
              className="ad-button ad-button-primary"
            >
              {!canApply ? "ცვლილება არ არის" : "დადასტურება — "+willChange+" პროდუქტი / "+imagesToAttach+" ფოტო / "+draftChanges+" მონახაზი"}
            </button>
            <button onClick={() => void cancel()} disabled={Boolean(busy)} className="ad-button ad-button-secondary">
              გაუქმება
            </button>
          </div>
          <p className="text-[11px] font-light leading-4 text-black/55">
            დადასტურებამდე კატალოგში არაფერი იცვლება. ფასები ამ ფაილით არ იცვლება —
            ფასი მხოლოდ ფასების მართვიდან ქვეყნდება.
          </p>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "good" | "warn" | "bad" }) {
  const colour =
    tone === "good" ? "text-[#1b7a3d]" : tone === "bad" ? "text-sale" : tone === "warn" ? "text-[#9a6b00]" : "";
  return (
    <div className="ad-import-stat">
      <p className="text-[11px] font-light uppercase tracking-[0.04em] text-black/55">{label}</p>
      <p className={`text-[18px] font-semibold ${colour}`}>{formatNumber(value)}</p>
    </div>
  );
}
