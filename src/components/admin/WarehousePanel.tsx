"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type WarehouseView = {
  id: string;
  apex_warehouse_code: string;
  name: string;
  is_sellable_online: boolean;
};

/**
 * Warehouses (§11).
 *
 * `is_sellable_online` is the switch that decides whether a warehouse's stock
 * is offered on the website at all — a shop floor holding three sofas is not
 * the same as three sofas available to a web customer.
 */
export function WarehousePanel({ warehouses }: { warehouses: WarehouseView[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/stock/warehouse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: String(data.get("code") || ""),
          name: String(data.get("name") || ""),
          sellable: data.get("sellable") === "on",
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) { setError(json.error ?? "ვერ შეინახა."); return; }
      setOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (id: string, sellable: boolean) => {
    await fetch("/api/admin/stock/warehouse", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, sellable }),
    });
    router.refresh();
  };

  return (
    <div className="border border-line">
      <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-2">
        <span className="text-[12px] font-semibold uppercase tracking-[0.04em]">საწყობები</span>
        <button onClick={() => setOpen((v) => !v)} className="text-[12px] font-light underline underline-offset-4">
          {open ? "დახურვა" : "დამატება"}
        </button>
      </div>

      {open && (
        <form onSubmit={create} className="flex flex-wrap items-end gap-3 border-b border-line p-4">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">APEX კოდი</span>
            <input name="code" required className="h-9 w-32 border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">დასახელება</span>
            <input name="name" required className="h-9 w-56 border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
          </label>
          <label className="flex items-center gap-2 pb-2 text-[12px] font-light">
            <input type="checkbox" name="sellable" className="h-[14px] w-[14px] accent-black" />
            ონლაინ იყიდება
          </label>
          <button type="submit" disabled={busy} className="eh-btn eh-btn--filled !h-9 !px-4 !text-[12px]">
            შენახვა
          </button>
          {error && <p className="w-full text-[12px] text-sale">{error}</p>}
        </form>
      )}

      {warehouses.length === 0 ? (
        <p className="px-4 py-6 text-center text-[12px] font-light text-black/55">
          საწყობი ჯერ არ არის. APEX-ის ჩართვამდე შეგიძლია ხელით დაამატო — მარაგს
          სხვაგვარად დასადები ადგილი არ აქვს.
        </p>
      ) : (
        <ul className="divide-y divide-line text-[12px]">
          {warehouses.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
              <span className="font-medium">{w.name}</span>
              <span className="text-black/55">{w.apex_warehouse_code}</span>
              <label className="ml-auto flex items-center gap-2 font-light">
                <input
                  type="checkbox"
                  checked={w.is_sellable_online}
                  onChange={(e) => void toggle(w.id, e.target.checked)}
                  className="h-[14px] w-[14px] accent-black"
                />
                ონლაინ იყიდება
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
