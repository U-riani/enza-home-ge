"use client";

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
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<SheetProblem[]>([]);
  const [results, setResults] = useState<Resolution[]>([]);
  const [progress, setProgress] = useState("");
  const [applied, setApplied] = useState<{ written: number; failed: number } | null>(null);
  const [open, setOpen] = useState(false);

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
      setStage("idle");
    }
  };

  const apply = async () => {
    const ready = results.filter((r) => r.state === "ready") as
      Extract<Resolution, { state: "ready" }>[];
    if (ready.length === 0) return;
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
      setError(err instanceof Error ? err.message : "შენახვა ვერ დასრულდა.");
      setApplied({ written, failed });
      setStage("checked");
    } finally {
      setProgress("");
    }
  };

  const counts = summarise(
    results.filter((r) => r.state !== ("unreachable" as Resolution["state"])),
    results.filter((r) => (r.state as string) === "unreachable").length,
  );
  const busy = stage === "reading" || stage === "applying";

  return (
    <section className="border border-line bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">პროდუქტების ფოტოები Excel-იდან</h2>
        <button
          onClick={() => setOpen((v) => !v)}
          className="text-[11px] font-light underline underline-offset-2 text-black/60"
        >
          {open ? "ფაილის ფორმატი — დამალვა" : "ფაილის ფორმატი"}
        </button>
      </div>
      <p className="mt-1 max-w-3xl text-[12px] font-light leading-5 text-black/60">
        ატვირთეთ Excel ან CSV, სადაც თითო სტრიქონში პროდუქტია (SKU ან დასახელება)
        და ფოტოს პირდაპირი მისამართი. ჯერ შემოწმდება — რომელი პროდუქტი იპოვა,
        რომელი ვერ, და რომელი მისამართი არ არის ნამდვილი ფოტო — და მხოლოდ
        შემდეგ ინახება.
      </p>

      {open && (
        <div className="mt-3 overflow-x-auto border border-line">
          <table className="w-full text-left text-[11px]">
            <tbody className="divide-y divide-line">
              {EXAMPLE.map((row, i) => (
                <tr key={i} className={i === 0 ? "bg-surface font-medium" : "font-light"}>
                  {row.map((cell) => <td key={cell} className="px-3 py-1.5">{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-line bg-surface px-3 py-2 text-[11px] font-light leading-4 text-black/60">
            SKU-ს სვეტი სჯობს: დასახელება ამ კატალოგში უნიკალური არ არის და თუ
            ერთი სახელით ორი პროდუქტია, ასეთი სტრიქონი არ გამოიყენება. მისამართი
            https-ით უნდა იწყებოდეს და პირდაპირ ფოტოს აბრუნებდეს — Google Drive-ის
            ან Dropbox-ის გაზიარების ბმული გვერდს აბრუნებს და არ გამოდგება.
          </p>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px] cursor-pointer">
          ფაილის არჩევა
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void onFile(f);
            }}
            className="hidden"
          />
        </label>
        {progress && <span className="text-[12px] font-light text-black/60">{progress}</span>}
        {error && <span className="text-[12px] text-sale">{error}</span>}
      </div>

      {problems.length > 0 && (
        <div className="mt-3 border border-[#e8c98a] bg-[#fdf6e6] p-3">
          <p className="text-[12px] font-medium text-[#7a5a12]">
            ფაილის {problems.length} სტრიქონი არ წაკითხულა
          </p>
          <ul className="mt-1 space-y-0.5 text-[11px] font-light leading-4 text-[#7a5a12]">
            {problems.slice(0, 8).map((p) => (
              <li key={p.row}>სტრიქონი {p.row}: {p.message}</li>
            ))}
            {problems.length > 8 && <li>…და კიდევ {problems.length - 8}</li>}
          </ul>
        </div>
      )}

      {results.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
            <span>დასაყენებელი: <strong className="font-medium">{counts.ready}</strong></span>
            {counts.unchanged > 0 && <span className="text-black/60">უცვლელი: {counts.unchanged}</span>}
            {counts.unreachable > 0 && <span className="text-sale">ფოტო არ იხსნება: {counts.unreachable}</span>}
            {counts.missing > 0 && <span className="text-sale">ვერ მოიძებნა: {counts.missing}</span>}
            {counts.ambiguous > 0 && <span className="text-[#7a5a12]">ორაზროვანი: {counts.ambiguous}</span>}
          </div>

          <div className="max-h-72 overflow-y-auto border border-line">
            <table className="w-full min-w-[720px] text-left text-[11px]">
              <thead className="sticky top-0 bg-surface text-[10px] uppercase tracking-[0.04em]">
                <tr>
                  <th className="px-3 py-2 font-semibold">სტრ.</th>
                  <th className="px-3 py-2 font-semibold">პროდუქტი</th>
                  <th className="px-3 py-2 font-semibold">ფოტო</th>
                  <th className="px-3 py-2 font-semibold">შედეგი</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {results.map((r) => {
                  const state = r.state as string;
                  const who = state === "missing" || state === "ambiguous"
                    ? (r.row.sku || r.row.name)
                    : `${(r as { sku: string }).sku} · ${(r as { name: string }).name}`;
                  const tone = state === "ready" ? "text-[#1f6b3a]"
                    : state === "unchanged" ? "text-black/55"
                    : state === "ambiguous" ? "text-[#7a5a12]" : "text-sale";
                  const label = state === "ready" ? "დაყენდება"
                    : state === "unchanged" ? "უცვლელი"
                    : (r as { message?: string }).message ?? state;
                  return (
                    <tr key={`${r.row.row}-${r.row.url}`}>
                      <td className="px-3 py-1.5 align-top text-black/55">{r.row.row}</td>
                      <td className="px-3 py-1.5 align-top">{who}</td>
                      <td className="max-w-[220px] truncate px-3 py-1.5 align-top font-light text-black/60">
                        {r.row.url}
                      </td>
                      <td className={`px-3 py-1.5 align-top font-light ${tone}`}>{label}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => void apply()}
              disabled={busy || counts.ready === 0}
              className="eh-btn eh-btn--filled !h-9 !px-4 !text-[12px]"
            >
              {counts.ready} ფოტოს დაყენება
            </button>
            {applied && (
              <span className="text-[12px] font-light">
                შენახულია <strong className="font-medium">{applied.written}</strong>
                {applied.failed > 0 && <span className="text-sale"> · ვერ შეინახა {applied.failed}</span>}
              </span>
            )}
            <span className="text-[11px] font-light text-black/55">
              ფოტო ხელით დაყენებულად ჩაიწერება — კატალოგის იმპორტი მას ვერ გადააწერს.
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
