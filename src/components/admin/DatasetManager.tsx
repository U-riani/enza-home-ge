"use client";

import { ImportDropzone, ImportSteps } from "./ui/imports";
import { AdminAlert, AdminButton } from "./ui/primitives";
import { AdminDialog } from "./ui/interactive";
import { formatDateTime, formatNumber } from "@/lib/format";

import { useEffect, useMemo, useState } from "react";
import { INVENTORY } from "@/data/inventory";
import { MASTER } from "@/data/master";
import { readWorkbook, readWorkbookDetailed } from "@/lib/import/readWorkbook";
import { parseInventorySheet, parseMasterSheet } from "@/lib/import/parse";
import { parsePriceSheet } from "@/lib/import/price";
import { buildPricePreview, resolvePriceRecords, type PricePreview } from "@/lib/import/priceDiff";
import type { Dataset, ImportMode, VersionMeta } from "@/lib/datasets";
import { DATASET_LABEL, MODE_LABEL } from "@/lib/datasets";
import type { PriceRecord } from "@/lib/pricing-types";

/**
 * Upload → validate → preview → confirm, shared by all three datasets.
 *
 * Parsing and the diff happen in the browser so the owner sees the change list
 * before anything leaves the machine. Only the confirm button sends records to
 * the server, which re-validates them and performs the atomic swap. Cancelling
 * or closing the page changes nothing.
 */

const REQUIRED: Record<Dataset, string> = {
  pricing: "შტრიხკოდი / SKU · ფასი   (არასავალდებულო: ძველი ფასი)",
  inventory: "შტრიხკოდი · live ნაშთი   (არასავალდებულო: რეზერვი · საწყობი)",
  master: "Item ID · MTO/MTS   (არასავალდებულო: Malzeme Kodu · Ürün Durumu)",
};

const NOTE: Record<Dataset, string> = {
  pricing: "ცვლის მხოლოდ ფასებსა და ფასდაკლებებს. მარაგს, MTS/MTO-ს და კატალოგს არ ეხება.",
  inventory:
    "ერთი პროდუქტი რამდენიმე საწყობში ჯამდება: გასაყიდი = ნაშთების ჯამი − რეზერვების ჯამი. ფასებსა და MTS/MTO-ს არ ეხება.",
  master: "ცვლის მხოლოდ MTS/MTO-ს და შეკვეთადობას. ფასებსა და მარაგის რაოდენობას არ ეხება.",
};

type Preview =
  | { kind: "pricing"; data: PricePreview; records: PriceRecord[] }
  | { kind: "inventory"; rows: number; records: unknown[]; warnings: string[]; errors: string[] }
  | { kind: "master"; rows: number; records: unknown[]; warnings: string[]; errors: string[] };

export function DatasetManager({ dataset, modern = false, canPublish = true }: { dataset: Dataset; modern?: boolean; canPublish?: boolean }) {
  // partial is the agreed default: a product absent from an upload keeps its price
  const [loaded,setLoaded]=useState(false);
  const [readError,setReadError]=useState<string|null>(null);
  const [rollbackId,setRollbackId]=useState<string|null>(null);
  const [mode, setMode] = useState<ImportMode>("partial");
  const [file, setFile] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [history, setHistory] = useState<VersionMeta[]>([]);
  const [active, setActive] = useState<{ meta: VersionMeta | null; count: number } | null>(null);
  /** rows of the active pricing version, so the preview can show real "was" values */
  const [activePrices, setActivePrices] = useState<PriceRecord[]>([]);

  /**
   * The catalogue, from the database rather than from the bundle.
   *
   * This list decides which uploaded rows count as "matched". It used to be
   * the 600 products compiled into `src/data/products.ts`, so a price for any
   * of the other 3,755 showed as unmatched in the preview and was then
   * accepted by the publish route, which asks the database. The two now ask
   * the same question of the same source.
   */
  const [catalogue, setCatalogue] = useState<{ sku: string; name: string }[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  /**
   * 🔴 An empty catalogue is NOT the same as "no products matched".
   *
   * This list decides which uploaded rows count as matched. When the fetch
   * failed it used to fall back to an empty list — and then every row of a
   * perfectly good price file was reported as "not in the catalogue", which
   * reads as a broken file rather than a broken screen. Now the screen says
   * so and refuses to take a file until it can answer the question honestly.
   */
  const [catalogueError, setCatalogueError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/catalogue")
      .then((r) => r.json())
      .then((d: { products?: { sku: string; name: string }[]; complete?: boolean; error?: string }) => {
        if (cancelled) return;
        if (!d.products || d.products.length === 0) {
          // the database's own words are kept, but they are the DETAIL — the
          // headline has to be readable by whoever is uploading prices
          setCatalogueError(d.error ?? "პასუხი ცარიელია.");
          return;
        }
        setCatalogue(d.products);
        setCatalogueError(d.complete === false ? "კატალოგი ნაწილობრივ ჩაიტვირთა." : null);
      })
      .catch(() => {
        if (!cancelled) setCatalogueError("კატალოგი ვერ ჩაიტვირთა — კავშირი ვერ შედგა.");
      })
      .finally(() => { if (!cancelled) setCatalogueLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const known = useMemo(() => new Set(catalogue.map((p) => p.sku)), [catalogue]);
  const nameList = useMemo(() => catalogue, [catalogue]);

  const refresh = async () => {
    setLoaded(false);setReadError(null);
    try {
      const [hr,ar]=await Promise.all([fetch(`/api/admin/${dataset}/history`,{cache:"no-store"}),fetch(`/api/admin/${dataset}/publish?records=${dataset==="pricing"?1:0}`,{cache:"no-store"})]);
      const [h,a]=await Promise.all([hr.json(),ar.json()]);
      if(!hr.ok||!ar.ok||!Array.isArray(h.history)||!a||a.error||(dataset==="pricing"&&!Array.isArray(a.records)))throw new Error(a?.error??h?.error??"მოქმედი მონაცემები ვერ ჩაიტვირთა.");
      setHistory(h.history.length===0 && Array.isArray(a.history)?a.history:h.history);setActive(a);
      if(dataset==="pricing")setActivePrices(a.records as PriceRecord[]);
      setLoaded(true);
    }catch(e){setReadError(e instanceof Error?e.message:"მონაცემები ვერ ჩაიტვირთა.");}
  };
  useEffect(() => { void refresh(); /* eslint-disable-next-line */ }, [dataset]);

  async function onFile(f: File) {
    if (!canPublish || busy || catalogueLoading || !loaded || readError) return;
    if (catalogueError) {
      // judging a price file against a catalogue we could not read would
      // report every row as unknown — better to refuse than to mislead
      setFatal(`${catalogueError} სანამ არ ჩაიტვირთება, ფასების შემოწმება არასწორი იქნება — გადატვირთეთ გვერდი.`);
      setFile(null);
      return;
    }
    setBusy(true); setFatal(null); setPreview(null); setDone(null); setFile(f.name);
    try {
      if (dataset === "pricing") {
        // only the first sheet: trailing shipment sheets carry conflicting prices
        const read = await readWorkbookDetailed(f, "first");
        const parsed = parsePriceSheet(read.sheet, f.name, known);
        parsed.sheetName = read.sheetName;
        parsed.skippedSheets = read.skipped;
        if (parsed.rejected) { setFatal(parsed.errors.join(" ")); return; }
        /**
         * Compare against what a customer sees right now, not against the
         * stored pricing version. Until a version is published the site shows
         * the catalogue figure, so that is the honest "ძველი ფასი" to display.
         */
        const published = new Map(activePrices.map((r) => [r.sku, r]));
        // The baseline is the PUBLISHED price and nothing else. The old code
        // fell back to the compiled catalogue figure for a SKU with no
        // published price — exactly the unconfirmed number the pricing
        // discipline exists to keep out of a decision. A SKU with no published
        // price simply shows as new, which is what it is.
        const data = buildPricePreview(parsed, published, nameList, mode);
        /**
         * The merge base is the PUBLISHED version only, never the display
         * baseline. Merging the catalogue in would quietly publish 600
         * unconfirmed figures alongside the owner's real ones.
         */
        setPreview({ kind: "pricing", data, records: resolvePriceRecords(parsed, published, mode) });
      } else if (dataset === "inventory") {
        const sheet = await readWorkbook(f);
        const p = parseInventorySheet(sheet, f.name, known);
        if (p.report.rejected) { setFatal(p.report.errors.join(" ")); return; }
        setPreview({
          kind: "inventory", rows: p.report.totalRows, records: p.records,
          warnings: [`${p.records.length} პროდუქტი დაემთხვა`,
                     `${p.report.counts.unmatched} მწკრივი კატალოგში არ არის`],
          errors: p.report.counts.invalid ? [`${p.report.counts.invalid} არასწორი მწკრივი`] : [],
        });
      } else {
        const sheet = await readWorkbook(f);
        const p = parseMasterSheet(sheet, f.name, known);
        if (p.report.rejected) { setFatal(p.report.errors.join(" ")); return; }
        setPreview({
          kind: "master", rows: p.report.totalRows, records: p.records,
          warnings: [`${p.records.length} პროდუქტი დაემთხვა`,
                     `${p.report.counts.unmatched} მწკრივი კატალოგში არ არის`],
          errors: p.report.counts.invalid ? [`${p.report.counts.invalid} არასწორი მწკრივი`] : [],
        });
      }
    } catch (e) {
      setFatal(e instanceof Error ? e.message : "ფაილის წაკითხვა ვერ მოხერხდა");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!preview || !canPublish || busy || !loaded || readError) return;
    setBusy(true); setFatal(null);
    try {
      const records = preview.kind === "pricing" ? preview.records : preview.records;
      const res = await fetch(`/api/admin/${dataset}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fileName: file, mode, records }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFatal([json.error, ...(json.details ?? [])].filter(Boolean).join(" · "));
        return;
      }
      setDone(`ახალი ვერსია გააქტიურდა — ${json.meta?.recordCount ?? records.length} ჩანაწერი`);
      setPreview(null);
      await refresh();
    } catch (e) {
      setFatal(e instanceof Error ? e.message : "გამოქვეყნება ვერ მოხერხდა");
    } finally {
      setBusy(false);
    }
  }

  async function rollback(id: string) {
    if (!canPublish || busy || !loaded || readError) return;
    setBusy(true); setFatal(null);
    try {
      const res = await fetch(`/api/admin/${dataset}/rollback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const json = await res.json();
      if (!res.ok) { setFatal(json.error ?? "დაბრუნება ვერ მოხერხდა"); return; }
      setDone("წინა ვერსია აღდგენილია");setPreview(null);setFile(null);setRollbackId(null);
      await refresh();
    } catch(e){setFatal(e instanceof Error?e.message:"დაბრუნება ვერ მოხერხდა.");} finally {
      setBusy(false);
    }
  }

  const fallbackCount =
    dataset === "inventory" ? INVENTORY.records.length
    : dataset === "master" ? MASTER.records.length
    : catalogue.length;

  return (
    <div className="space-y-6">
      <section className={modern?"ad-card":"border border-line bg-white p-5"}>
        <h2 className="text-[15px] font-semibold">მიმდინარე მონაცემები</h2>
        {readError ? <AdminAlert tone="danger">{readError}</AdminAlert> : !loaded ? <p role="status" className="ad-hint">იტვირთება…</p> : active?.meta ? (
          <p className="mt-2 text-[13px] font-light">
            ვერსია <strong>{active.meta.id}</strong> · {active.count} ჩანაწერი ·{" "}
            {formatDateTime(active.meta.publishedAt)} · ფაილი{" "}
            <strong>{active.meta.fileName}</strong>
          </p>
        ) : (
          <p className="mt-2 text-[13px] font-light text-black/60">
            გამოქვეყნებული ვერსია ჯერ არ არის — საიტი იყენებს პროექტში ჩაშენებულ მონაცემებს
            ({fallbackCount} ჩანაწერი).
          </p>
        )}
      </section>

      {canPublish&&<section className={modern?"ad-card":"border border-line bg-white p-5"}>
        <h2 className="text-[15px] font-semibold">Excel-ის ატვირთვა</h2>
        {modern&&<div className="mt-3"><ImportSteps step={done?4:busy&&preview?3:preview?2:1}/></div>}
        <div className="mt-3 border border-line bg-surface p-4 text-[12px] font-light leading-5">
          <p className="font-medium text-black">სავალდებულო სვეტები</p>
          <p>{REQUIRED[dataset]}</p>
          <p className="mt-2">{NOTE[dataset]}</p>
        </div>

        <fieldset className="mt-4">
          <legend className="text-[12px] font-medium">იმპორტის რეჟიმი</legend>
          {(["partial", "full"] as ImportMode[]).map((m) => (
            <label key={m} className="mt-2 flex items-start gap-2 text-[12px] font-light">
              <input
                type="radio" name="mode" checked={mode === m} disabled={busy}
                onChange={() => { setMode(m); setPreview(null);setFile(null);setDone(null); }}
                className="mt-[3px]"
              />
              <span>{MODE_LABEL[m]}</span>
            </label>
          ))}
        </fieldset>

        {modern?<div className="mt-4"><ImportDropzone onFile={onFile} disabled={busy||catalogueLoading||Boolean(catalogueError)||!loaded||Boolean(readError)} fileName={file} progress={busy?"მუშავდება…":null}/></div>:
        <label className="mt-4 flex cursor-pointer flex-col items-center justify-center border-2 border-dashed border-line-strong bg-white px-6 py-8 text-center transition-colors hover:border-black/40">
          <input
            type="file" accept=".xlsx,.xls,.csv" className="sr-only"
            disabled={busy || catalogueLoading || !loaded || Boolean(readError) || Boolean(catalogueError)}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }}
          />
          <span className="text-[13px] font-medium">
            {catalogueError ? "ატვირთვა დროებით შეუძლებელია" : busy ? "მუშავდება…" : "აირჩიეთ Excel ფაილი"}
          </span>
          <span className="mt-1 text-[11px] font-light text-black/55">.xlsx, .xls ან .csv</span>
        </label>}

      {catalogueError && (
        <div className="border border-sale bg-[#fdf1f1] p-4 text-[12px] font-light leading-5">
          <p className="font-medium text-sale">კატალოგი ვერ ჩაიტვირთა.</p>
          <p className="mt-1 break-all text-black/60">
            <code className="bg-white px-1">{catalogueError}</code>
          </p>
          <p className="mt-1 text-black/70">
            ფასების შემოწმება კატალოგს ადარებს — სანამ ის არ ჩაიტვირთება, ყველა სტრიქონი
            „კატალოგში არ არის“-ად გამოჩნდებოდა. გადატვირთეთ გვერდი და სცადეთ თავიდან.
          </p>
        </div>
      )}

        {fatal && (
          <p className="mt-4 border border-sale/40 bg-sale/5 p-3 text-[12px] text-sale">{fatal}</p>
        )}
        {done && (
          <p className="mt-4 border border-[#1c7a4a]/30 bg-[#1c7a4a]/5 p-3 text-[13px] text-[#1c7a4a]">
            ✓ {done}
          </p>
        )}
      </section>}

      {preview && canPublish && (
        <section className={modern?"ad-card":"border-2 border-black bg-white p-5"}>
          <h2 className="text-[15px] font-semibold">იმპორტის შემოწმება</h2>
          <p className="mt-1 text-[12px] font-light text-black/60">
            ქვემოთ ნაჩვენებია რა შეიცვლება. დადასტურებამდე არაფერი შენახულა.
          </p>

          {preview.kind === "pricing" ? (
            <>
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-3">
                {([
                  ["სულ ჩანაწერი", preview.data.counts.rows],
                  ["ნაპოვნი პროდუქტი", preview.data.counts.matched],
                  ["ფასი შეიცვალა", preview.data.counts.changed],
                  ["ფასდაკლება შეიცვალა", preview.data.counts.discountChanged],
                  ["უცვლელი", preview.data.counts.unchanged],
                  ["ვერ მოიძებნა", preview.data.counts.unmatched],
                  ["დუბლიკატი", preview.data.counts.duplicate],
                  ["შეცდომა", preview.data.counts.invalid],
                  ["ფაილში არ არის", preview.data.counts.missing],
                ] as const).map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b border-line py-1">
                    <dt className="font-light">{k}</dt>
                    <dd className="font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              {preview.data.warnings.map((w) => {
                const alert = w.startsWith("ყურადღება");
                return (
                  <p
                    key={w}
                    className={`mt-3 border p-3 text-[12px] ${
                      alert
                        ? "border-sale/50 bg-sale/5 font-medium text-sale"
                        : "border-[#c98a2e]/40 bg-[#c98a2e]/5"
                    }`}
                  >
                    {w}
                  </p>
                );
              })}
              <ChangeTable changes={preview.data.changes} />
            </>
          ) : (
            <>
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-3">
                <div className="flex justify-between border-b border-line py-1">
                  <dt className="font-light">დამუშავებული მწკრივი</dt><dd className="font-medium">{preview.rows}</dd>
                </div>
                <div className="flex justify-between border-b border-line py-1">
                  <dt className="font-light">ჩანაწერი</dt><dd className="font-medium">{preview.records.length}</dd>
                </div>
              </dl>
              {preview.warnings.map((w) => (
                <p key={w} className="mt-2 text-[12px] font-light text-black/70">· {w}</p>
              ))}
              {preview.errors.map((w) => (
                <p key={w} className="mt-2 text-[12px] text-sale">· {w}</p>
              ))}
            </>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              onClick={() => { setPreview(null); setFile(null); }}
              className={modern?"ad-button ad-button-secondary":"eh-btn eh-btn--outlined"} disabled={busy}
            >
              გაუქმება
            </button>
            <button onClick={confirm} className={modern?"ad-button ad-button-primary":"eh-btn eh-btn--filled"} disabled={busy||!loaded||Boolean(readError)}>
              {busy ? "ქვეყნდება…" : "დადასტურება და გამოქვეყნება"}
            </button>
          </div>
        </section>
      )}

      <section className={modern?"ad-card":"border border-line bg-white p-5"}>
        <h2 className="text-[15px] font-semibold">იმპორტის ისტორია</h2>
        {readError?<AdminAlert tone="danger">{readError}</AdminAlert>:!loaded?<p role="status" className="ad-hint">იტვირთება…</p>:history.length === 0 ? (
          <p className="mt-2 text-[13px] font-light text-black/60">ჯერ არაფერი აიტვირთა.</p>
        ) : (
          <div className={modern?"ad-table-frame overflow-x-auto mt-3":"mt-3 overflow-x-auto"}>
            <table className={modern?"ad-table min-w-[640px]":"w-full min-w-[640px] text-[12px]"}>
              <thead className="border-b border-line text-left font-medium">
                <tr>
                  <th className="py-2">თარიღი</th><th>ფაილი</th><th>ჩანაწერი</th>
                  <th>რეჟიმი</th><th>მომხმარებელი</th><th></th>
                </tr>
              </thead>
              <tbody className="font-light">
                {history.map((h, i) => (
                  <tr key={h.id} className="border-b border-line">
                    <td className="py-2">{formatDateTime(h.publishedAt)}</td>
                    <td className="max-w-[220px] truncate">{h.fileName}</td>
                    <td>{h.recordCount}</td>
                    <td>{h.mode === "full" ? "სრული" : "ნაწილობრივი"}</td>
                    <td>{h.publishedBy}</td>
                    <td className="text-right">
                      {canPublish && i > 0 && (
                        <button
                          onClick={() => modern?setRollbackId(h.id):void rollback(h.id)}
                          disabled={busy||!loaded||Boolean(readError)||Boolean(preview)}
                          className="underline underline-offset-2 hover:text-enza-blue-deep"
                        >
                          ამ ვერსიაზე დაბრუნება
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modern&&<AdminDialog open={rollbackId!==null} title="წინა ვერსიაზე დაბრუნება" onDismiss={()=>setRollbackId(null)} dismissDisabled={busy} footer={<><AdminButton disabled={busy} onClick={()=>setRollbackId(null)}>გაუქმება</AdminButton><AdminButton variant="danger" disabled={busy||!rollbackId} onClick={()=>{if(rollbackId)void rollback(rollbackId);}}>დადასტურება</AdminButton></>}><AdminAlert tone="warning">მოქმედი ფასების სია შეიცვლება არჩეული ვერსიით. ცვლილება საიტზე აისახება.</AdminAlert>{fatal&&<AdminAlert tone="danger">{fatal}</AdminAlert>}</AdminDialog>}
      <p className="text-[11px] font-light text-black/55">
        {DATASET_LABEL[dataset]} — ცვლილება მხოლოდ ამ ნაკრებს ეხება. დანარჩენი ორი
        მონაცემთა წყარო უცვლელი რჩება.
      </p>
    </div>
  );
}

function ChangeTable({ changes }: { changes: PricePreview["changes"] }) {
  const shown = changes.filter((c) => c.kind !== "unchanged").slice(0, 100);
  if (shown.length === 0) {
    return <p className="mt-4 text-[13px] font-light">ცვლილება არ არის — ყველა ფასი უცვლელია.</p>;
  }
  const money = (v: number | null) => (v === null ? "—" : `${formatNumber(v)} ₾`);
  return (
    <div className="mt-4 max-h-[420px] overflow-auto border border-line">
      <table className="w-full min-w-[680px] text-[12px]">
        <thead className="sticky top-0 border-b border-line bg-surface text-left font-medium">
          <tr>
            <th className="p-2">პროდუქტი</th><th>SKU</th>
            <th>ძველი ფასი</th><th>ახალი ფასი</th>
            <th>ძველი ფასდაკლება</th><th>ახალი ფასდაკლება</th><th>ცვლილება</th>
          </tr>
        </thead>
        <tbody className="font-light">
          {shown.map((c) => (
            <tr key={c.sku} className="border-b border-line">
              <td className="max-w-[200px] truncate p-2">{c.name}</td>
              <td>{c.sku}</td>
              <td>{money(c.oldPrice)}</td>
              <td className="font-medium">{money(c.newPrice)}</td>
              <td>{money(c.oldWas)}</td>
              <td>{money(c.newWas)}</td>
              <td>
                {c.kind === "new" ? "ახალი"
                  : c.kind === "cleared" ? "გასუფთავდება"
                  : c.kind === "both" ? "ფასი + ფასდაკლება"
                  : c.kind === "price" ? "ფასი" : "ფასდაკლება"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {changes.length > shown.length && (
        <p className="p-2 text-[11px] font-light text-black/55">
          ნაჩვენებია პირველი {shown.length} ცვლილება {changes.length}-დან.
        </p>
      )}
    </div>
  );
}
