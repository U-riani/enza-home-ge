"use client";

import { ImportSteps, ImportDropzone } from "./ui/imports";
import { AdminStats, AdminAlert, AdminButton, AdminStatus, AdminTable } from "./ui/primitives";
import { useState } from "react";
import { readWorkbook } from "@/lib/import/readWorkbook";
import {
  FIELD_LABEL, parseBulkSheet, type BulkRow, type Change, type SheetProblem,
} from "@/lib/bulk-import";

/**
 * One file: products, prices and photographs (owner's request, 2026-11-15).
 *
 * CHECK, THEN APPLY, and the check is the point of the screen — it names
 * every change before anything is written, so a file with a column in the
 * wrong place is caught by the owner reading „ფასი: 1299 → 15" rather than by
 * a customer.
 *
 * The apply runs in three passes, in this order:
 *
 *   1. text and photographs, 40 rows at a time — each is its own product
 *      write, so a chunk that fails costs only its own rows;
 *   2. the prices, ONCE, for the whole file. They are published as a single
 *      version merged over the active one, because the storefront reads one
 *      version and nothing else: fifty rows published alone would unprice the
 *      other eleven hundred products;
 *   3. a report of what was written.
 */

type Stage = "idle" | "reading" | "checked" | "applying" | "done";

const CHUNK = 40;

type Result =
  | { state: "ready"; row: BulkRow; sku: string; name: string; changes: Change[] }
  | { state: "unchanged"; row: BulkRow; sku: string; name: string }
  | { state: "missing" | "ambiguous"; row: BulkRow; message: string }
  | { state: "unreachable"; row: BulkRow; sku: string; name: string; message: string };

export function BulkImport() {
  const [view,setView] = useState<"all"|"ready"|"unchanged"|"errors">("all");
  const [page,setPage] = useState(1);
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<SheetProblem[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [progress, setProgress] = useState("");
  const [fileName, setFileName] = useState("");
  const [done, setDone] = useState<
    { texts: number; photos: number; prices: number; kept: number; failed: number } | null
  >(null);

  const post = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/admin/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string } & Record<string, unknown>;
    if (!res.ok || !data.ok) throw new Error(data.error ?? "ვერ შესრულდა.");
    return data;
  };

  const onFile = async (file: File) => {
    if(stage==="reading"||stage==="applying")return;
    setView("all");setPage(1);setProblems([]);setColumns([]);setProgress("");
    setStage("reading");
    setError(null);
    setResults([]);
    setDone(null);
    setFileName(file.name);
    try {
      const parsed = parseBulkSheet(await readWorkbook(file));
      setProblems(parsed.problems);
      setColumns(parsed.columns);
      if (parsed.rows.length === 0) {
        setStage("idle");
        if (parsed.problems.length === 0) setError("ფაილში წასაკითხი სტრიქონი არ არის.");
        return;
      }
      const out: Result[] = [];
      for (let i = 0; i < parsed.rows.length; i += CHUNK) {
        setProgress(`მოწმდება ${Math.min(i + CHUNK, parsed.rows.length)} / ${parsed.rows.length}`);
        const data = await post({ action: "check", rows: parsed.rows.slice(i, i + CHUNK) });
        out.push(...(data.results as Result[]));
        setResults([...out]);
      }
      setProgress("");
      setStage("checked");
    } catch (err) {
      setError(err instanceof Error ? err.message : "ფაილი ვერ წაიკითხა.");
      setStage("idle");setResults([]);setProgress("");
    }
  };

  const ready = results.filter((r) => r.state === "ready") as Extract<Result, { state: "ready" }>[];
  const counts = {
    ready: ready.length,
    unchanged: results.filter((r) => r.state === "unchanged").length,
    missing: results.filter((r) => r.state === "missing").length,
    ambiguous: results.filter((r) => r.state === "ambiguous").length,
    unreachable: results.filter((r) => r.state === "unreachable").length,
    texts: ready.reduce((n, r) => n + r.changes.filter(
      (c) => c.field !== "price" && c.field !== "oldPrice" && c.field !== "photo").length, 0),
    photos: ready.filter((r) => r.changes.some((c) => c.field === "photo")).length,
    prices: ready.filter((r) => r.changes.some(
      (c) => c.field === "price" || c.field === "oldPrice")).length,
  };

  const apply = async () => {
    if (stage !== "checked" || ready.length === 0) return;
    setStage("applying");
    setError(null);
    let texts = 0;
    let photos = 0;
    let failed = 0;
    try {
      for (let i = 0; i < ready.length; i += CHUNK) {
        setProgress(`ინახება ${Math.min(i + CHUNK, ready.length)} / ${ready.length}`);
        const slice = ready.slice(i, i + CHUNK).map((r) => ({
          sku: r.sku,
          fields: Object.fromEntries(
            Object.entries(r.row.fields).filter(([f]) =>
              r.changes.some((c) => c.field === f)),
          ),
          photo: r.changes.some((c) => c.field === "photo") ? r.row.photo : "",
        }));
        const data = await post({ action: "apply", rows: slice });
        texts += Number(data.texts ?? 0);
        photos += Number(data.photos ?? 0);
        failed += (data.failures as unknown[] | undefined)?.length ?? 0;
      }

      // the prices, once, for the whole file
      const prices = ready
        .filter((r) => r.changes.some((c) => c.field === "price" || c.field === "oldPrice"))
        .map((r) => ({ sku: r.sku, price: r.row.price, oldPrice: r.row.oldPrice }))
        .filter((p): p is { sku: string; price: number; oldPrice: number | null } =>
          typeof p.price === "number");
      let published = 0;
      let kept = 0;
      if (prices.length > 0) {
        setProgress(`ფასები ქვეყნდება (${prices.length})`);
        const data = await post({ action: "prices", prices, fileName });
        published = Number(data.published ?? 0);
        kept = Number(data.kept ?? 0);
      }

      setDone({ texts, photos, prices: published, kept, failed });
      setStage("done");
    } catch (err) {
      setError((err instanceof Error ? err.message : "შენახვა ვერ დასრულდა.")+" · ნაწილი შესაძლოა უკვე შენახულია; ხელახლა შეამოწმეთ ფაილი.");
      setStage("idle");
    } finally {
      setProgress("");
    }
  };

  const busy = stage === "reading" || stage === "applying";

  const filtered = results.filter(r=>view==="all"||r.state===view||(view==="errors"&&r.state!=="ready"&&r.state!=="unchanged"));
  const pages=Math.max(1,Math.ceil(filtered.length/50));
  const current=Math.min(page,pages);
  return (
    <div className="ad-page">
      <ImportSteps step={stage==="done"?4:stage==="applying"?3:stage==="checked"?2:1}/>
      <section className="ad-card">
        <ImportDropzone onFile={onFile} disabled={busy} fileName={fileName} progress={progress}/>
        {error&&<div className="mt-3"><AdminAlert tone="danger">{error}</AdminAlert></div>}
        {columns.length > 0 && (
          <p className="mt-3 text-[11px] font-light leading-5 text-black/60">
            ფაილში ნაპოვნი სვეტები:{" "}
            {columns.map((c) => FIELD_LABEL[c] ?? (c === "sku" ? "SKU" : c)).join(" · ")}
          </p>
        )}
      </section>

      {problems.length > 0 && (
        <div className="ad-alert ad-alert-warning">
          <p className="text-[12px] font-medium text-[#7a5a12]">
            ფაილის {problems.length} სტრიქონი არ წაკითხულა
          </p>
          <ul className="mt-2 max-h-56 overflow-auto space-y-1 text-[12px]">
            {problems.map((p) => <li key={p.row}>სტრიქონი {p.row}: {p.message}</li>)}
          </ul>
        </div>
      )}

      {results.length > 0 && (
        <section className="space-y-3">
          <AdminStats items={[
            {label:"მზადაა განახლებისთვის",value:counts.ready,icon:"check"},
            {label:"უცვლელი",value:counts.unchanged},
            {label:"პრობლემური ჩანაწერები",value:counts.unreachable+counts.missing+counts.ambiguous+problems.length,icon:"alert"},
          ]}/>
          <p className="ad-hint">ტექსტური ველები: {counts.texts} · ფასები: {counts.prices} · ფოტოები: {counts.photos}</p>
          <div className="ad-actions">{(["all","ready","unchanged","errors"] as const).map(v=><AdminButton key={v} variant={view===v?"primary":"secondary"} aria-pressed={view===v} onClick={()=>{setView(v);setPage(1);}}>{({all:"ყველა",ready:"ცვლილებები",unchanged:"უცვლელი",errors:"შეცდომები"})[v]}</AdminButton>)}</div>
          <AdminTable label="იმპორტის პრევიუ" className="min-w-[700px]">
              <thead className="sticky top-0 bg-surface text-[10px] uppercase tracking-[0.04em]">
                <tr>
                  <th className="px-3 py-2 font-semibold">სტრ.</th>
                  <th className="px-3 py-2 font-semibold">პროდუქტი</th>
                  <th className="px-3 py-2 font-semibold">რა შეიცვლება</th><th>სტატუსი</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.slice((current-1)*50,current*50).map((r) => {
                  const who = r.state === "missing" || r.state === "ambiguous"
                    ? (r.row.sku || r.row.name)
                    : `${(r as { sku: string }).sku} · ${(r as { name: string }).name}`;
                  return (
                    <tr key={r.row.row}>
                      <td className="px-3 py-1.5 align-top text-black/55">{r.row.row}</td>
                      <td className="px-3 py-1.5 align-top">{who}</td>
                      <td className="px-3 py-1.5 align-top">
                        {r.state === "ready" ? (
                          <ul className="space-y-0.5">
                            {r.changes.map((c) => (
                              <li key={c.field}>
                                <span className="font-medium">{FIELD_LABEL[c.field] ?? c.field}:</span>{" "}
                                <span className="text-black/55">{c.from || "—"}</span>
                                {" → "}
                                <span className="font-medium">{c.to}</span>
                              </li>
                            ))}
                          </ul>
                        ) : r.state === "unchanged" ? (
                          <span className="font-light text-black/55">უცვლელი</span>
                        ) : (
                          <span className="font-light text-sale">
                            {(r as { message: string }).message}
                          </span>
                        )}
                      </td><td><AdminStatus tone={r.state==="ready"?"success":r.state==="unchanged"?"neutral":"danger"}>{r.state==="ready"?"მზადაა":r.state==="unchanged"?"უცვლელი":"შეცდომა"}</AdminStatus></td>
                    </tr>
                  );
                })}
              {filtered.length===0&&<tr><td colSpan={4}>ჩანაწერი არ არის</td></tr>}</tbody>
          </AdminTable>
          <div className="ad-pagination"><span>{filtered.length} ჩანაწერი · გვერდი {current} / {pages}</span><div className="ad-actions"><AdminButton disabled={current<=1} onClick={()=>setPage(current-1)}>წინა</AdminButton><AdminButton disabled={current>=pages} onClick={()=>setPage(current+1)}>შემდეგი</AdminButton></div></div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => void apply()}
              disabled={stage !== "checked" || counts.ready === 0}
              className="ad-button ad-button-primary"
            >
              {counts.ready} პროდუქტის განახლება
            </button>
            {(stage==="checked"||stage==="idle")&&<AdminButton onClick={()=>{setStage("idle");setResults([]);setProblems([]);setColumns([]);setFileName("");setError(null);}}>გაუქმება</AdminButton>}
            {done && (
              <span className="text-[12px] font-light">
                შენახულია: ტექსტი <strong className="font-medium">{done.texts}</strong>
                {" · "}ფოტო <strong className="font-medium">{done.photos}</strong>
                {" · "}ფასი <strong className="font-medium">{done.prices}</strong>
                {done.kept > 0 && (
                  <span className="text-black/55"> (უცვლელად გამოქვეყნდა {done.kept})</span>
                )}
                {done.failed > 0 && <span className="text-sale"> · ვერ შეინახა {done.failed}</span>}
              </span>
            )}
          </div>

          {counts.prices > 0 && stage !== "done" && (
            <p className="text-[11px] font-light leading-5 text-black/60">
              ფასები ახალ ვერსიად გამოქვეყნდება — დანარჩენი პროდუქტების ფასები
              უცვლელად გადმოყვება და ერთი დაწკაპუნებით უკან დაბრუნებადია
              „ფასების" გვერდიდან.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
