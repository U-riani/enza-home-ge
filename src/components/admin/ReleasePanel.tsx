"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RELEASE_BLOCKERS } from "@/lib/stock-sync-codes";

export type CandidateView = {
  reservation_id: string;
  order_number: string;
  order_status: string;
  apex_order_number: string | null;
  sku: string;
  name_ka: string;
  warehouse_name: string;
  quantity: number;
  apex_quantity_at_pending: number | null;
  apex_quantity_now: number | null;
  last_apex_sync_at: string | null;
  is_releasable: boolean;
  blocked_by: string | null;
};

/**
 * §15.3 — letting go of a hold once APEX has shown the movement.
 *
 * This is not part of the sync and never will be: §16 says synchronisation
 * must never touch a reservation. So the sync refreshes APEX's figures, and
 * this screen shows what those figures now justify — with every pending hold
 * listed, including the ones it will not release and why.
 *
 * The evidence is shown as numbers rather than a verdict, because the sales
 * team is the one who knows whether the ERP order went in: "5 → 4 since the
 * hold" is checkable, "releasable" is not.
 */
export function ReleasePanel({ candidates }: { candidates: CandidateView[] }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const releasable = candidates.filter((c) => c.is_releasable);
  const ids = releasable.filter((c) => chosen[c.reservation_id]).map((c) => c.reservation_id);

  const release = async () => {
    setBusy(true); setError(null); setDone(null);
    try {
      const res = await fetch("/api/admin/stock/release", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = (await res.json()) as { ok?: boolean; released?: number; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შესრულდა."); return; }
      setDone(`გათავისუფლდა ${data.released ?? ids.length} ჯავშანი.`);
      setChosen({});
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  if (candidates.length === 0) {
    return (
      <div className="border border-line p-4">
        <p className="text-[13px] font-semibold">APEX-ის ჩამოჭრის მოლოდინში</p>
        <p className="mt-1 text-[12px] font-light text-black/60">
          ასეთი ჯავშანი ამჟამად არ არის.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 border border-line p-4">
      <div>
        <p className="text-[13px] font-semibold">
          APEX-ის ჩამოჭრის მოლოდინში ({candidates.length})
        </p>
        <p className="mt-1 text-[12px] font-light leading-5 text-black/65">
          ჯავშანი მარაგს აკლებს მანამ, სანამ APEX-ში მოძრაობა არ გამოჩნდება (§15.2).
          გათავისუფლება სინქრონიზაციის ნაწილი არ არის — §16-ით სინქრონიზაცია ჯავშანს ვერ
          შეეხება, ამიტომ ეს ცალკე, მტკიცებულებით გადაწყვეტილებაა.
        </p>
      </div>

      <ul className="divide-y divide-line text-[12px]">
        {candidates.map((c) => (
          <li key={c.reservation_id} className="flex flex-wrap items-center gap-3 py-2">
            <input
              type="checkbox"
              disabled={!c.is_releasable}
              checked={Boolean(chosen[c.reservation_id])}
              onChange={(e) =>
                setChosen((s) => ({ ...s, [c.reservation_id]: e.target.checked }))
              }
              className="h-4 w-4"
            />
            <span className="min-w-[200px] flex-1">
              {c.name_ka}
              <span className="block text-[11px] font-light text-black/55">
                SKU {c.sku} · {c.warehouse_name} · {c.order_number}
                {c.apex_order_number && ` · APEX ${c.apex_order_number}`}
              </span>
            </span>
            <span className="whitespace-nowrap text-[11px] font-light text-black/70">
              ჯავშანი {c.quantity} · APEX {c.apex_quantity_at_pending ?? "—"} →{" "}
              {c.apex_quantity_now ?? "—"}
            </span>
            <span className="w-full text-[11px] font-light sm:w-56 sm:text-right">
              {c.is_releasable ? (
                <span className="text-black/70">გათავისუფლებადია</span>
              ) : (
                <span className="text-[#9a6b00]">
                  {RELEASE_BLOCKERS[c.blocked_by ?? ""] ?? c.blocked_by}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => void release()}
          disabled={busy || ids.length === 0}
          className="eh-btn eh-btn--filled !h-9 !px-4 !text-[12px]"
        >
          გათავისუფლება ({ids.length})
        </button>
        {releasable.length > 0 && (
          <button
            onClick={() =>
              setChosen(Object.fromEntries(releasable.map((c) => [c.reservation_id, true])))
            }
            disabled={busy}
            className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px]"
          >
            ყველა გათავისუფლებადის მონიშვნა
          </button>
        )}
      </div>

      {error && <p className="text-[12px] text-sale">{error}</p>}
      {done && <p className="text-[12px] text-black/70">{done}</p>}
    </div>
  );
}
