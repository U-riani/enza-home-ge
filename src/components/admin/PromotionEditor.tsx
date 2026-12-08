"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type PromotionEdit = {
  id: string;
  code: string;
  title_ka: string;
  body_ka: string | null;
  discount_percent: number | null;
  discount_amount: string | null;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  placements: string[];
};

const PLACEMENTS: [string, string][] = [
  ["account", "ანგარიშის გვერდი"],
  ["home", "მთავარი"],
  ["product", "პროდუქტის გვერდი"],
];

/**
 * One campaign (§6): text, figure, window and where it appears.
 *
 * Percentage and amount are mutually exclusive — a campaign that claims both
 * tells the same customer two different things, and the database refuses it
 * as well, so this form cannot be worked around by posting directly.
 */
export function PromotionEditor({ promotion }: { promotion?: PromotionEdit }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [places, setPlaces] = useState<string[]>(promotion?.placements ?? []);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/admin/promotions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: promotion?.id ?? null,
          code: promotion?.code ?? String(f.get("code") || ""),
          title_ka: String(f.get("title") || ""),
          body_ka: String(f.get("body") || ""),
          discount_percent: String(f.get("percent") || ""),
          discount_amount: String(f.get("amount") || ""),
          is_active: f.get("active") === "on",
          starts_at: String(f.get("starts") || ""),
          ends_at: String(f.get("ends") || ""),
          placements: places,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      setSaved(true);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const date = (v: string | null) => (v ? v.slice(0, 10) : "");

  return (
    <form onSubmit={submit} className="space-y-3 border border-line p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[12px] font-medium">სათაური*</span>
          <input name="title" defaultValue={promotion?.title_ka ?? ""} required className="eh-input" />
        </label>
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[12px] font-medium">ტექსტი</span>
          <input name="body" defaultValue={promotion?.body_ka ?? ""} className="eh-input" />
        </label>
        {!promotion && (
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium">კოდი</span>
            <input name="code" placeholder="summer-10" className="eh-input" />
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">ფასდაკლება — პროცენტი</span>
          <input
            name="percent"
            defaultValue={promotion?.discount_percent ?? ""}
            inputMode="numeric"
            placeholder="10"
            className="eh-input"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">ფასდაკლება — თანხა (₾)</span>
          <input
            name="amount"
            defaultValue={promotion?.discount_amount ?? ""}
            inputMode="numeric"
            placeholder="100"
            className="eh-input"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">დაწყება</span>
          <input name="starts" type="date" defaultValue={date(promotion?.starts_at ?? null)} className="eh-input" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">დასრულება</span>
          <input name="ends" type="date" defaultValue={date(promotion?.ends_at ?? null)} className="eh-input" />
        </label>
      </div>

      <div>
        <span className="mb-1 block text-[12px] font-medium">სად გამოჩნდეს</span>
        <div className="flex flex-wrap gap-4">
          {PLACEMENTS.map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 text-[12px] font-light">
              <input
                type="checkbox"
                checked={places.includes(value)}
                onChange={(e) =>
                  setPlaces((p) => (e.target.checked ? [...p, value] : p.filter((x) => x !== value)))
                }
                className="h-[14px] w-[14px] accent-black"
              />
              {label}
            </label>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2 text-[12px] font-medium">
        <input
          type="checkbox"
          name="active"
          defaultChecked={promotion?.is_active ?? false}
          className="h-[14px] w-[14px] accent-black"
        />
        აქტიურია
      </label>

      {error && <p className="text-[12px] text-sale">{error}</p>}
      {saved && <p className="text-[12px] text-[#1b7a3d]">შენახულია — საიტზე 5 წუთში აისახება.</p>}

      <button type="submit" disabled={busy} className="eh-btn eh-btn--filled !h-9 !px-4 !text-[12px]">
        {busy ? "ინახება…" : promotion ? "შენახვა" : "კამპანიის შექმნა"}
      </button>
    </form>
  );
}
