"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type StockRowView = {
  inventory_id: string;
  sku: string;
  name_ka: string;
  apex_product_code: string | null;
  warehouse_name: string;
  is_sellable_online: boolean;
  apex_quantity: number;
  manual_adjustment: number;
  reserved_active: number;
  reserved_pending_apex: number;
  available_quantity: number;
  last_apex_sync_at: string | null;
};

/**
 * The §32 table: one line per product per warehouse, with every term of the
 * availability sum visible beside the result.
 *
 * Showing the terms is the point. "Website available 3" with no explanation is
 * where a sales team starts distrusting the system; APEX 5 − reserved 1 −
 * pending 1 = 3 is a number they can check.
 */
export function StockTable({ rows }: { rows: StockRowView[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState("0");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (inventoryId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/stock/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inventoryId, value: Number(value), reason }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "ვერ შეინახა.");
        return;
      }
      setEditing(null);
      setReason("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  if (rows.length === 0) {
    return (
      <div className="border border-line py-16 text-center text-[13px] font-light text-black/55">
        მარაგის ჩანაწერი ჯერ არ არის — ის APEX-ის სინქრონიზაციიდან მოვა.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto border border-line">
        <table className="w-full min-w-[920px] text-left text-[12px]">
          <thead className="bg-surface text-[11px] uppercase tracking-[0.04em]">
            <tr>
              <th className="px-3 py-2 font-semibold">პროდუქტი</th>
              <th className="px-3 py-2 font-semibold">საწყობი</th>
              <th className="px-3 py-2 text-right font-semibold">APEX</th>
              <th className="px-3 py-2 text-right font-semibold">რეზერვი</th>
              <th className="px-3 py-2 text-right font-semibold">APEX-ის მოლოდინში</th>
              <th className="px-3 py-2 text-right font-semibold">ხელით</th>
              <th className="px-3 py-2 text-right font-semibold">ხელმისაწვდომი</th>
              <th className="px-3 py-2 font-semibold"> </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.inventory_id} className={r.is_sellable_online ? undefined : "bg-black/[0.02]"}>
                <td className="px-3 py-2 align-top">
                  <span className="block font-medium">{r.name_ka}</span>
                  <span className="block text-[11px] font-light text-black/55">
                    SKU {r.sku}
                    {r.apex_product_code && ` · APEX ${r.apex_product_code}`}
                  </span>
                </td>
                <td className="px-3 py-2 align-top">
                  {r.warehouse_name}
                  {!r.is_sellable_online && (
                    <span className="block text-[11px] font-light text-black/55">ონლაინ არ იყიდება</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right align-top tabular-nums">{r.apex_quantity}</td>
                <td className="px-3 py-2 text-right align-top tabular-nums">{r.reserved_active}</td>
                <td className="px-3 py-2 text-right align-top tabular-nums">{r.reserved_pending_apex}</td>
                <td className="px-3 py-2 text-right align-top tabular-nums">
                  {r.manual_adjustment !== 0 ? (
                    <span className="font-medium text-[#9a6b00]">
                      {r.manual_adjustment > 0 ? "+" : ""}
                      {r.manual_adjustment}
                    </span>
                  ) : (
                    <span className="text-black/55">0</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right align-top text-[14px] font-semibold tabular-nums">
                  {r.available_quantity}
                </td>
                <td className="px-3 py-2 align-top">
                  {editing === r.inventory_id ? (
                    <div className="flex flex-col gap-2">
                      <input
                        value={value}
                        onChange={(e) => setValue(e.target.value.replace(/[^\d-]/g, ""))}
                        inputMode="numeric"
                        aria-label="კორექტირება"
                        className="h-8 w-20 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                      />
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="მიზეზი (სავალდებულო)"
                        className="h-8 w-48 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => void save(r.inventory_id)}
                          disabled={busy || reason.trim().length < 3}
                          className="eh-btn eh-btn--filled !h-8 !px-3 !text-[11px]"
                        >
                          შენახვა
                        </button>
                        <button
                          onClick={() => { setEditing(null); setError(null); }}
                          className="text-[11px] font-light underline underline-offset-4"
                        >
                          გაუქმება
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setEditing(r.inventory_id);
                        setValue(String(r.manual_adjustment));
                        setReason("");
                      }}
                      className="text-[11px] font-light underline underline-offset-4"
                    >
                      კორექტირება
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="text-[12px] text-sale">{error}</p>}
      <p className="text-[11px] font-light leading-4 text-black/55">
        ხელმისაწვდომი = APEX + ხელით − რეზერვი − APEX-ის მოლოდინში, და არასდროს
        ნაკლები ნულზე. APEX-ის რიცხვს მხოლოდ სინქრონიზაცია წერს.
      </p>
    </div>
  );
}
