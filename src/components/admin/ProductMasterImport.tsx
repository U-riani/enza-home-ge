"use client";

import { useState } from "react";
import { formatNumber } from "@/lib/format";
import { useRouter } from "next/navigation";
import { readWorkbook } from "@/lib/import/readWorkbook";
import {
  parseProductMasterSheet, MASTER_FIELDS,
  type MasterField, type MasterSheetParse,
} from "@/lib/import/productMaster";

type Counts = {
  total: number; created: number; updated: number;
  unchanged: number; invalid: number; duplicate: number;
};

type Staged = {
  batchId: string;
  counts: Counts;
  parse: MasterSheetParse;
  fileName: string;
};

type ProblemRow = {
  row_number: number; sku: string | null; name_ka: string | null;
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
export function ProductMasterImport({ apexMapped, apexTotal }: {
  apexMapped: number;
  apexTotal: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [staged, setStaged] = useState<Staged | null>(null);
  const [problems, setProblems] = useState<ProblemRow[]>([]);
  const [applied, setApplied] = useState<{ created: number; updated: number } | null>(null);

  const onFile = async (file: File) => {
    setBusy("ფაილი იკითხება…");
    setError(null);
    setApplied(null);
    setProblems([]);
    try {
      const sheet = await readWorkbook(file);
      const parse = parseProductMasterSheet(sheet);
      if (parse.missingRequired) {
        setError("SKU-ის სვეტი ვერ ვიპოვე — სათაურების სტრიქონში უნდა ერქვას SKU ან არტიკული.");
        setBusy(null);
        return;
      }
      if (parse.rows.length === 0) {
        setError("ფაილში ვერცერთი სტრიქონი ვერ წავიკითხე.");
        setBusy(null);
        return;
      }

      setBusy(`${parse.rows.length} სტრიქონი იტვირთება…`);
      const res = await fetch("/api/admin/master/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, mode: "partial", rows: parse.rows }),
      });
      const data = (await res.json()) as { batchId?: string; counts?: Counts; error?: string };
      if (!res.ok || !data.batchId || !data.counts) {
        setError(data.error ?? "ატვირთვა ვერ მოხერხდა.");
        setBusy(null);
        return;
      }
      setStaged({ batchId: data.batchId, counts: data.counts, parse, fileName: file.name });

      const probs = await fetch(`/api/admin/master/rows?batchId=${data.batchId}`).then((r) => r.json());
      setProblems(Array.isArray(probs.rows) ? probs.rows : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ფაილი ვერ წაიკითხა.");
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!staged) return;
    setBusy("ინახება…");
    setError(null);
    try {
      const res = await fetch("/api/admin/master/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: staged.batchId }),
      });
      const data = (await res.json()) as { ok?: boolean; created?: number; updated?: number; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "დადასტურება ვერ მოხერხდა.");
        return;
      }
      setApplied({ created: data.created ?? 0, updated: data.updated ?? 0 });
      setStaged(null);
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!staged) return;
    await fetch("/api/admin/master/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: staged.batchId }),
    });
    setStaged(null);
    setProblems([]);
  };

  const willChange = staged ? staged.counts.created + staged.counts.updated : 0;

  return (
    <div className="space-y-6">
      {/* why this screen matters right now */}
      <div className="border border-line bg-surface p-4 text-[12px] font-light leading-5">
        <p>
          <strong className="font-medium">APEX-ის კოდი:</strong>{" "}
          {formatNumber(apexMapped)} / {formatNumber(apexTotal)} პროდუქტზე.
        </p>
        <p className="mt-1 text-black/70">
          სპეციფიკაციის §10-ით APEX-სა და საიტს შორის ერთადერთი დასაშვები კავშირი
          `apex_product_code`-ია. სანამ ის ცარიელია, ERP-ის ინტეგრაციას შესაერთებელი
          არაფერი აქვს — ეს ატვირთვა სწორედ ამ სვეტს ავსებს.
        </p>
      </div>

      {!staged && (
        <label className="block cursor-pointer border border-dashed border-line-strong p-8 text-center">
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
              e.target.value = "";
            }}
          />
          <span className="text-[13px] font-medium">Excel / CSV ფაილის არჩევა</span>
          <span className="mt-1 block text-[12px] font-light text-black/55">
            სავალდებულოა მხოლოდ SKU-ის სვეტი. დანარჩენი სვეტები არჩევითია — ცარიელი
            უჯრა არსებულ მნიშვნელობას არ შლის.
          </span>
        </label>
      )}

      {busy && <p className="text-[13px] font-light text-black/60">{busy}</p>}
      {error && <p className="border border-sale/40 bg-sale/5 p-3 text-[12px] text-sale">{error}</p>}

      {applied && (
        <div className="border border-line p-4 text-[13px]">
          <p className="font-medium">ჩატვირთვა დასრულდა.</p>
          <p className="mt-1 font-light text-black/70">
            განახლდა {applied.updated}, დაემატა {applied.created} (ახალი პროდუქტი იქმნება
            დამალული — გამოაჩინეთ მას შემდეგ, რაც ფოტო და ფასი ექნება).
          </p>
        </div>
      )}

      {staged && (
        <div className="space-y-4">
          <div className="border border-line">
            <div className="border-b border-line bg-surface px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.04em]">
              პრევიუ — {staged.fileName}
            </div>
            <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="სულ" value={staged.counts.total} />
              <Stat label="დაემატება" value={staged.counts.created} tone="good" />
              <Stat label="განახლდება" value={staged.counts.updated} tone="good" />
              <Stat label="უცვლელი" value={staged.counts.unchanged} />
              <Stat label="დუბლიკატი" value={staged.counts.duplicate} tone={staged.counts.duplicate ? "warn" : undefined} />
              <Stat label="შეცდომა" value={staged.counts.invalid} tone={staged.counts.invalid ? "bad" : undefined} />
            </div>
          </div>

          <div className="border border-line p-4">
            <p className="text-[12px] font-semibold uppercase tracking-[0.04em]">ამოცნობილი სვეტები</p>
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
          </div>

          {problems.length > 0 && (
            <div className="border border-line">
              <div className="border-b border-line bg-surface px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.04em]">
                ყურადღება — {problems.length} სტრიქონი
              </div>
              <ul className="max-h-[300px] divide-y divide-line overflow-y-auto text-[12px]">
                {problems.map((p) => (
                  <li key={p.row_number} className="flex gap-3 px-4 py-2">
                    <span className="w-12 shrink-0 text-black/55">#{p.row_number}</span>
                    <span className="w-32 shrink-0 font-medium">{p.sku ?? "—"}</span>
                    <span className="font-light text-black/70">{p.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => void apply()}
              disabled={Boolean(busy) || willChange === 0}
              className="eh-btn eh-btn--filled"
            >
              {willChange === 0 ? "ცვლილება არ არის" : `დადასტურება — ${willChange} ცვლილება`}
            </button>
            <button onClick={() => void cancel()} disabled={Boolean(busy)} className="eh-btn eh-btn--outlined">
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
    <div className="bg-white px-4 py-3">
      <p className="text-[11px] font-light uppercase tracking-[0.04em] text-black/55">{label}</p>
      <p className={`text-[18px] font-semibold ${colour}`}>{formatNumber(value)}</p>
    </div>
  );
}
