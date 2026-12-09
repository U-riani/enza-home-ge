"use client";

import { ImportSteps, ImportDropzone } from "./ui/imports";
import { AdminAlert, AdminButton, AdminStats, AdminStatus, AdminTable } from "./ui/primitives";
import { useState } from "react";
import { readWorkbook } from "@/lib/import/readWorkbook";
import {
  parsePhotoSheet, summarise,
  type PhotoRow, type Resolution, type SheetProblem,
} from "@/lib/photo-import";

/**
 * Bulk product photographs from a spreadsheet (owner's request, 2026-11-14).
 *
 * Sits above the banners on the site-photos screen and shares nothing with
 * them: banners are editorial slots with a key and a default, these are
 * product photographs written to `products.admin_image_url`.
 *
 * THE FLOW IS CHECK, THEN APPLY, and the check is not a formality:
 *
 *   · a name that matches two products is refused rather than applied to
 *     both — 49 products in this catalogue are called „საშინაო ტექსტილი";
 *   · every address is fetched before anything is written, because a Google
 *     Drive link is a valid https URL that returns an HTML page, and written
 *     into the catalogue it is a broken photograph nobody is told about.
 *
 * Both run in chunks of 50. A file of 400 rows is 400 outbound fetches, and
 * one request for all of them would hit the server's time limit and leave the
 * owner with „it failed" and no idea how much had been written.
 */

type Stage = "idle" | "reading" | "checked" | "applying" | "done";

const CHUNK = 50;

/** One line of a column the owner can copy into their own file. */
const EXAMPLE = [
  ["SKU", "დასახელება", "ფოტო"],
  ["1361960", "ENRIC სავარძელი", "https://cdn.example.com/enric-cream.jpg"],
];

export function ProductPhotoImport() {
  const [fileName,setFileName]=useState("");
  const [view,setView]=useState<"all"|"ready"|"unchanged"|"errors">("all");
  const [page,setPage]=useState(1);
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<SheetProblem[]>([]);
  const [results, setResults] = useState<Resolution[]>([]);
  const [progress, setProgress] = useState("");
  const [applied, setApplied] = useState<{ written: number; failed: number } | null>(null);

  const post = async (action: string, rows: unknown[]) => {
    const res = await fetch("/api/admin/products/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, rows }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string } & Record<string, unknown>;
    if (!res.ok || !data.ok) throw new Error(data.error ?? "ვერ შესრულდა.");
    return data;
  };

  const onFile = async (file: File) => {
    if(stage==="reading"||stage==="applying")return;
    setFileName(file.name);setView("all");setPage(1);setProblems([]);
    setStage("reading");
    setError(null);
    setResults([]);
    setApplied(null);
    setProgress("");
    try {
      const sheet = await readWorkbook(file);
      const parsed = parsePhotoSheet(sheet);
      setProblems(parsed.problems);
      if (parsed.rows.length === 0) {
        setStage("idle");
        if (parsed.problems.length === 0) setError("ფაილში წასაკითხი სტრიქონი არ არის.");
        return;
      }

      const out: Resolution[] = [];
      for (let i = 0; i < parsed.rows.length; i += CHUNK) {
        setProgress(`მოწმდება ${Math.min(i + CHUNK, parsed.rows.length)} / ${parsed.rows.length}`);
        const data = await post("check", parsed.rows.slice(i, i + CHUNK));
        out.push(...(data.results as Resolution[]));
        setResults([...out]);
      }
      setProgress("");
      setStage("checked");
    } catch (err) {
      setError(err instanceof Error ? err.message : "ფაილი ვერ წაიკითხა.");
      setStage("idle");setResults([]);setProgress("");
    }
  };

  const apply = async () => {
    const ready = results.filter((r) => r.state === "ready") as
      Extract<Resolution, { state: "ready" }>[];
    if (stage!=="checked"||ready.length === 0) return;
    setStage("applying");
    setError(null);
    let written = 0;
    let failed = 0;
    try {
      for (let i = 0; i < ready.length; i += CHUNK) {
        setProgress(`ინახება ${Math.min(i + CHUNK, ready.length)} / ${ready.length}`);
        const data = await post(
          "apply",
          ready.slice(i, i + CHUNK).map((r) => ({ sku: r.sku, url: r.row.url })),
        );
        written += Number(data.written ?? 0);
        failed += (data.failures as unknown[] | undefined)?.length ?? 0;
      }
      setApplied({ written, failed });
      setStage("done");
    } catch (err) {
      setError((err instanceof Error ? err.message : "შენახვა ვერ დასრულდა.")+" · ნაწილი შესაძლოა უკვე შენახულია. ხელახლა შეამოწმეთ ფაილი.");
      setApplied({ written, failed });
      setStage("idle");
    } finally {
      setProgress("");
    }
  };

  const counts = summarise(
    results.filter((r) => r.state !== ("unreachable" as Resolution["state"])),
    results.filter((r) => (r.state as string) === "unreachable").length,
  );
  const busy = stage === "reading" || stage === "applying";

  const filtered=results.filter(r=>view==="all"||r.state===view||(view==="errors"&&r.state!=="ready"&&r.state!=="unchanged"));
  const pages=Math.max(1,Math.ceil(filtered.length/50)),current=Math.min(page,pages);
  return <section className="ad-card grid gap-4">
    <h2 className="ad-card-title">პროდუქტების ფოტოები Excel-იდან</h2>
    <p className="ad-hint">SKU ან უნიკალური დასახელება და ფოტოს პირდაპირი HTTPS მისამართი. შემოწმების შემდეგ მხოლოდ დადასტურებული ცვლილებები შეინახება.</p>
    <details className="ad-card"><summary className="cursor-pointer font-medium">ფაილის ფორმატი</summary>
      <AdminTable label="ფაილის მაგალითი"><tbody>{EXAMPLE.map((r,i)=><tr key={i}>{r.map(cell=><td key={cell}>{cell}</td>)}</tr>)}</tbody></AdminTable>
      <p className="ad-hint">SKU სასურველია. Google Drive-ის ან Dropbox-ის გაზიარების ბმული არ გამოდგება.</p>
    </details>
    <ImportSteps step={stage==="done"?4:stage==="applying"?3:stage==="checked"?2:1}/>
    <ImportDropzone onFile={onFile} disabled={busy} fileName={fileName} progress={progress}/>
    {error&&<AdminAlert tone="danger">{error}</AdminAlert>}
    {problems.length>0&&<AdminAlert tone="warning"><strong>ფაილის {problems.length} სტრიქონი არ წაკითხულა</strong><ul className="max-h-56 overflow-auto mt-2">{problems.map((p,i)=><li key={i}>სტრიქონი {p.row}: {p.message}</li>)}</ul></AdminAlert>}
    {results.length>0&&<div className="grid gap-3">
      <AdminStats items={[
        {label:"დასაყენებელი",value:counts.ready},
        {label:"უცვლელი",value:counts.unchanged},
        {label:"პრობლემური",value:counts.missing+counts.ambiguous+counts.unreachable+problems.length},
      ]}/>
      <div className="ad-actions">{(["all","ready","unchanged","errors"] as const).map(v=><AdminButton key={v} variant={view===v?"primary":"secondary"} aria-pressed={view===v} onClick={()=>{setView(v);setPage(1);}}>{({all:"ყველა",ready:"ცვლილებები",unchanged:"უცვლელი",errors:"შეცდომები"})[v]}</AdminButton>)}</div>
      <AdminTable label="ფოტოების იმპორტის პრევიუ" className="min-w-[760px]">
        <thead><tr><th>სტრ.</th><th>პროდუქტი</th><th>ფოტოს მისამართი</th><th>შედეგი</th></tr></thead>
        <tbody>{filtered.slice((current-1)*50,current*50).map((r,i)=>{
          const state=r.state as string;
          const who="sku" in r?`${r.sku} · ${r.name}`:r.row.sku||r.row.name;
          const label=state==="ready"?"დაყენდება":state==="unchanged"?"უცვლელი":(r as {message?:string}).message??state;
          return <tr key={`${r.row.row}-${i}`}><td>{r.row.row}</td><td>{who}</td><td className="max-w-72 break-all">{r.row.url}</td><td><AdminStatus tone={state==="ready"?"success":state==="unchanged"?"neutral":"danger"}>{label}</AdminStatus></td></tr>;
        })}{filtered.length===0&&<tr><td colSpan={4}>ჩანაწერი არ არის</td></tr>}</tbody>
      </AdminTable>
      <div className="ad-pagination"><span>{filtered.length} ჩანაწერი · {current} / {pages}</span><div className="ad-actions"><AdminButton disabled={current<=1} onClick={()=>setPage(current-1)}>წინა</AdminButton><AdminButton disabled={current>=pages} onClick={()=>setPage(current+1)}>შემდეგი</AdminButton></div></div>
      <div className="ad-actions"><AdminButton variant="primary" disabled={stage!=="checked"||counts.ready===0} onClick={()=>void apply()}>{counts.ready} ფოტოს დაყენება</AdminButton>
        {(stage==="checked"||stage==="idle")&&<AdminButton onClick={()=>{setStage("idle");setResults([]);setProblems([]);setError(null);setFileName("");setApplied(null);}}>გაუქმება</AdminButton>}
      </div>
      <p className="ad-hint">ფოტო ხელით დაყენებულად ჩაიწერება — კატალოგის იმპორტი მას ვერ გადააწერს.</p>
      {applied&&<AdminAlert tone={stage!=="done"||applied.failed>0?"warning":"success"}>შენახულია {applied.written} · ვერ შეინახა {applied.failed}</AdminAlert>}
    </div>}
  </section>;
}
