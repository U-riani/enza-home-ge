"use client";

import { formatNumber } from "@/lib/format";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { readWorkbook } from "@/lib/import/readWorkbook";
import { parseStockFeedSheet, type StockFeedParse } from "@/lib/import/stockFeed";
import { FEED_PROBLEMS, SYNC_STATUS_LABEL } from "@/lib/stock-sync-codes";

type SyncRow = { product_code: string; warehouse_code: string; quantity: number | null };

type Result = {
  dry_run: boolean;
  log_id: string | null;
  status: string;
  received: number;
  inserted: number;
  updated: number;
  changed: number;
  unchanged: number;
  failed: number;
  duplicates: number;
  problems: { row: number; product_code: string | null; warehouse_code: string | null; problem: string }[];
  sample: { product_code: string; warehouse_code: string; from: number | null; to: number; new_row: boolean }[];
};

export type WarehouseChoice = {
  apex_warehouse_code: string;
  name: string;
  is_sellable_online: boolean;
};

/**
 * The daily APEX stock sync, driven by hand until the integration service
 * exists (§17).
 *
 * Nothing on this screen is computed in the browser. The preview is the
 * database's own dry run of the very rows that would be written, which is the
 * only kind of preview worth approving: a count produced here could disagree
 * with what the sync then does, and the admin would have approved the wrong
 * number.
 */
export function StockSyncPanel({ warehouses }: { warehouses: WarehouseChoice[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [parse, setParse] = useState<StockFeedParse | null>(null);
  const [rows, setRows] = useState<SyncRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const [preview, setPreview] = useState<Result | null>(null);
  const [applied, setApplied] = useState<Result | null>(null);

  const reset = () => {
    setParse(null); setRows([]); setPreview(null); setFileName("");
    if (input.current) input.current.value = "";
  };

  const send = async (feed: SyncRow[], code: string, apply: boolean) => {
    const res = await fetch("/api/admin/stock/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: feed, warehouseCode: code, apply }),
    });
    return (await res.json()) as { ok?: boolean; result?: Result; error?: string };
  };

  const onFile = async (file: File) => {
    setBusy("ფაილი იკითხება…");
    setError(null); setPreview(null); setApplied(null);
    try {
      const parsed = parseStockFeedSheet(await readWorkbook(file));
      if (parsed.missingRequired) {
        setError(
          "ეს ფაილი მარაგის ექსპორტს არ ჰგავს — სათაურებში უნდა იყოს პროდუქტის კოდი " +
          "(ProductCode / APEX კოდი) და რაოდენობა (Quantity / რაოდენობა).",
        );
        return;
      }
      if (parsed.rows.length === 0) {
        setError("ფაილში ვერცერთი ხაზი ვერ წავიკითხე.");
        return;
      }
      setParse(parsed);
      setFileName(file.name);
      const feed = parsed.rows.map((r) => ({
        product_code: r.product_code,
        warehouse_code: r.warehouse_code,
        quantity: r.quantity,
      }));
      setRows(feed);

      // a file with no warehouse column cannot be previewed until the admin
      // says which warehouse it is — guessing one would write real quantities
      // into the wrong shelf
      if (!parsed.hasWarehouseColumn && !warehouse) {
        setBusy(null);
        return;
      }
      setBusy(`${parsed.rows.length} ხაზი მოწმდება…`);
      const data = await send(feed, warehouse, false);
      if (!data.ok || !data.result) { setError(data.error ?? "შემოწმება ვერ მოხერხდა."); return; }
      setPreview(data.result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ფაილი ვერ წაიკითხა.");
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    setBusy("მოწმდება…"); setError(null);
    try {
      const data = await send(rows, warehouse, false);
      if (!data.ok || !data.result) { setError(data.error ?? "შემოწმება ვერ მოხერხდა."); return; }
      setPreview(data.result);
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    setBusy("იწერება…"); setError(null);
    try {
      const data = await send(rows, warehouse, true);
      if (!data.ok || !data.result) { setError(data.error ?? "ჩაწერა ვერ მოხერხდა."); return; }
      setApplied(data.result);
      reset();
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const needsWarehouse = parse !== null && !parse.hasWarehouseColumn && !warehouse;

  return (
    <div className="space-y-4 border border-line p-4">
      <div>
        <p className="text-[13px] font-semibold">APEX-ის მარაგის სინქრონიზაცია</p>
        <p className="mt-1 text-[12px] font-light leading-5 text-black/65">
          ფაილი APEX-იდან: პროდუქტის კოდი, საწყობის კოდი, რაოდენობა. ჩაიწერება მხოლოდ{" "}
          <code className="bg-surface px-1">apex_quantity</code> და სინქრონიზაციის დრო (§18) —
          ჯავშნები, ხელით კორექტირება, ფასები და ხილვადობა ხელშეუხებელია (§16, §19).
          ფაილში არმყოფი პოზიციები <strong className="font-medium">არ იცვლება</strong> —
          ხელით ატვირთული ფაილი შეიძლება ერთ საწყობს ან კატალოგის ნაწილს ფარავდეს,
          ამიტომ მასზე დაყრდნობით მარაგი არ ნულდება. სრულ სურათს მხოლოდ ღამის
          ავტომატური სინქრონიზაცია აცხადებს.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">ფაილი (CSV ან XLSX)</span>
          <input
            ref={input}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
            }}
            className="text-[12px]"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">
            საწყობი {needsWarehouse && <span className="text-sale">*</span>}
          </span>
          <select
            value={warehouse}
            onChange={(e) => setWarehouse(e.target.value)}
            className="h-9 min-w-[220px] border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black"
          >
            <option value="">ფაილის სვეტიდან</option>
            {warehouses.map((w) => (
              <option key={w.apex_warehouse_code} value={w.apex_warehouse_code}>
                {w.name} ({w.apex_warehouse_code}){w.is_sellable_online ? "" : " — არ იყიდება ონლაინ"}
              </option>
            ))}
          </select>
        </label>
        {parse && !preview && (
          <button
            onClick={() => void check()}
            disabled={busy !== null || needsWarehouse || rows.length === 0}
            className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px]"
          >
            შემოწმება
          </button>
        )}
      </div>

      {busy && <p className="text-[12px] font-light text-black/60">{busy}</p>}
      {error && <p className="text-[12px] text-sale">{error}</p>}

      {needsWarehouse && (
        <p className="bg-surface p-3 text-[12px] font-light leading-5">
          ფაილს საწყობის სვეტი არ აქვს. აირჩიეთ საწყობი, რომელსაც ეს რაოდენობები ეკუთვნის —
          სხვა საწყობის რიცხვების ჩაწერა ამ ფაილით ვერ მოხდება.
        </p>
      )}

      {parse && (
        <p className="text-[12px] font-light text-black/65">
          {fileName} · სათაური {parse.headerRow}-ე ხაზზე · {formatNumber(parse.rows.length)} ხაზი
          {parse.skipped > 0 && ` · ${parse.skipped} ცარიელი გამოტოვდა`}
          {!parse.hasWarehouseColumn && " · საწყობის სვეტი არ არის"}
        </p>
      )}

      {preview && (
        <div className="space-y-3 bg-surface p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em]">
            სიმულაცია — ჯერ არაფერი ჩაწერილა
          </p>
          <Figures r={preview} />

          {preview.sample.length > 0 && (
            <div>
              <p className="text-[11px] font-medium">რა შეიცვლება (ყველაზე დიდი სხვაობები)</p>
              <ul className="mt-1 divide-y divide-line text-[11px] font-light">
                {preview.sample.map((s, i) => (
                  <li key={i} className="flex justify-between gap-3 py-1">
                    <span>
                      {s.product_code} · {s.warehouse_code}
                      {s.new_row && <span className="text-black/55"> — ახალი ჩანაწერი</span>}
                    </span>
                    <span className="whitespace-nowrap">
                      {s.from ?? "—"} → <strong className="font-medium">{s.to}</strong>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview.problems.length > 0 && (
            <div>
              <p className="text-[11px] font-medium text-sale">
                პრობლემური ხაზები ({formatNumber(preview.failed)})
              </p>
              <ul className="mt-1 divide-y divide-line text-[11px] font-light">
                {preview.problems.map((p, i) => (
                  <li key={i} className="flex justify-between gap-3 py-1">
                    <span>
                      ხაზი {p.row} · {p.product_code ?? "—"} · {p.warehouse_code ?? "—"}
                    </span>
                    <span className="text-right text-black/70">
                      {FEED_PROBLEMS[p.problem] ?? p.problem}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] font-light text-black/55">
                ეს ხაზები არ ჩაიწერება; დანარჩენი ჩაიწერება.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => void apply()}
              disabled={busy !== null || preview.changed === 0}
              className="eh-btn eh-btn--filled !h-9 !px-4 !text-[12px]"
            >
              ჩაწერა ({formatNumber(preview.changed)} ცვლილება)
            </button>
            <button
              onClick={reset}
              disabled={busy !== null}
              className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px]"
            >
              გაუქმება
            </button>
            {preview.changed === 0 && (
              <span className="text-[11px] font-light text-black/55">
                ამ ფაილში ჩასაწერი არაფერია — ყველა რიცხვი უცვლელია.
              </span>
            )}
          </div>
        </div>
      )}

      {applied && (
        <div className="space-y-2 border border-line-strong p-3">
          <p className="text-[12px] font-medium">
            ჩაიწერა · {SYNC_STATUS_LABEL[applied.status] ?? applied.status}
          </p>
          <Figures r={applied} />
          <p className="text-[11px] font-light text-black/55">
            ჩანაწერი დაემატა ინტეგრაციის ჟურნალში (§45).
          </p>
        </div>
      )}
    </div>
  );
}

function Figures({ r }: { r: Result }) {
  const cells: [string, number][] = [
    ["მიღებული", r.received],
    ["შეიცვლება", r.changed],
    ["უცვლელი", r.unchanged],
    ["აქედან ახალი", r.inserted],
    ["პრობლემა", r.failed],
  ];
  return (
    <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-5">
      {cells.map(([label, value]) => (
        <div key={label} className="bg-white p-2">
          <p className="text-[10px] font-light text-black/55">{label}</p>
          <p className="text-[13px] font-semibold">{formatNumber(value)}</p>
        </div>
      ))}
    </div>
  );
}
