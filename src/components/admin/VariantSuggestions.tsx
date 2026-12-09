"use client";

import { AdminSearch, AdminEmpty } from "./ui/primitives";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export type SuggestedFamily = {
  group: string;
  members: { sku: string; name: string; size: string }[];
  /** the group keys its members already carry, if any */
  existing: string[];
};

/**
 * The size families worth confirming in one click (owner's item 5).
 *
 * Measured, not guessed: product names give 70 families over 262 products, and
 * only 31 of them have one product per size. The other 39 hold several colours
 * at the same size — six „essentials ხელის პირსახოცი" all 50x90 — so they are
 * not offered at all. Automation proposes; a person decides.
 */
export function VariantSuggestions({ families }: { families: SuggestedFamily[] }) {
  const router = useRouter();
  const [query,setQuery] = useState("");
  const [done, setDone] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const confirm = async (f: SuggestedFamily) => {
    setBusy(f.group);
    setError(null);
    try {
      const res = await fetch("/api/admin/products/variants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ group: f.group, skus: f.members.map((m) => m.sku) }),
      });
      const data = (await res.json()) as { ok?: boolean; written?: number; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      // Refresh the other tab and summary counts after confirmation.
      setDone((d) => ({ ...d, [f.group]: `${data.written ?? f.members.length} პროდუქტი` }));
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(null);
    }
  };

  if (families.length === 0) {
    return (
      <p className="border border-line p-4 text-[12px] font-light text-black/55">
        შემოთავაზება არ არის — ან ყველა უკვე დადასტურებულია, ან პროდუქტების
        სახელები ზომებით არ იყოფა.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-[12px] text-sale">{error}</p>}
      <AdminSearch value={query} onChange={e=>setQuery(e.target.value)} placeholder="ოჯახი, პროდუქტი ან SKU" label="შემოთავაზებების ძიება"/>
      {!families.some(f=>[f.group,...f.members.flatMap(m=>[m.sku,m.name,m.size])].some(v=>v.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))) && <AdminEmpty title="შემოთავაზება ვერ მოიძებნა"/>}
      {families.filter(f=>[f.group,...f.members.flatMap(m=>[m.sku,m.name,m.size])].some(v=>v.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))).map((f) => {
        const written = done[f.group];
        const grouped = f.existing.length > 0;
        return (
          <section key={f.group} className="ad-card">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[13px] font-semibold">{f.group}</p>
              {written ? (
                <span className="text-[11px] font-medium text-[#1f6b3a]">
                  ✓ დადასტურდა — {written}
                </span>
              ) : (
                <button
                  onClick={() => void confirm(f)}
                  disabled={busy !== null}
                  className="ad-button ad-button-primary"
                >
                  {busy === f.group ? "ინახება…" : `დადასტურება (${f.members.length})`}
                </button>
              )}
            </div>

            {grouped && !written && (
              <p className="mt-2 text-[11px] font-light leading-4 text-[#7a5a12]">
                ⚠︎ ნაწილი უკვე სხვა ჯგუფშია: {f.existing.join(", ")} — დადასტურება
                მათ ამ გასაღებზე გადაიტანს.
              </p>
            )}

            <ul className="mt-2 space-y-1">
              {f.members.map((m) => (
                <li key={m.sku} className="flex flex-wrap items-center gap-3 text-[12px]">
                  <span className="w-20 shrink-0 font-light text-black/55">{m.sku}</span>
                  <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  <span className="font-medium">{m.size}</span>
                  <Link
                    href={`/admin/products/${encodeURIComponent(m.sku)}`}
                    className="text-[11px] font-light underline underline-offset-2 text-black/60"
                  >
                    გახსნა
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
