"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export type Member = { sku: string; barcode: string | null; name_ka: string; size: string | null; slug: string; visible: boolean };

/**
 * The size family of one product (owner's item 5).
 *
 * Sizes are separate products in this catalogue, so „ზომის არჩევანი" on the
 * site is a link from one product to another. Which products belong together
 * is a decision, not data: the ERP's own `master_product_id` is unique on all
 * 1,280 linked rows, and grouping by name alone would put six 50x90 towels in
 * one "size" list. So the key is typed here, and the suggestion screen offers
 * the families that are safe to confirm in one click.
 *
 * A product with no family is the normal case, and its page then shows no
 * size row at all.
 */
export function ProductSizeGroup({
  sku,
  group,
  size,
  members,
}: {
  sku: string;
  group: string | null;
  /** this product's own size, so the screen can say why a family is useless */
  size: string | null;
  members: Member[];
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(group ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(sku)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(false);
    }
  };

  const siblings = members.filter((m) => m.sku !== sku);
  const effectiveSize = members.find(m=>m.sku===sku)?.size ?? size;
  const visibleSizes = new Set(members.filter(m=>m.visible).map(m=>(m.size??"").replace(/\s+/g," ").trim()).filter(Boolean));

  return (
    <section className="ad-editor-section">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[13px] font-semibold">ზომების ჯგუფი</p>
        <Link
          href="/admin/products/variants"
          className="text-[11px] font-light underline underline-offset-2 text-black/60"
        >
          შემოთავაზებული ჯგუფები →
        </Link>
      </div>
      <p className="mt-1 text-[11px] font-light leading-4 text-black/55">
        ერთი და იმავე ნივთის სხვადასხვა ზომა ცალკე პროდუქტია — თავისი კოდით,
        ფასით და მარაგით. ერთნაირი გასაღების მიცემით ისინი პროდუქტის გვერდზე
        ზომისა და ფერის არჩევანად გამოჩნდება. თითოეულ ვარიანტს მიუთითეთ თავისი ზომა.
      </p>

      {!(effectiveSize ?? "").trim() && (
        <p className="mt-2 border border-[#e6d9b8] bg-[#fdf8ec] px-2 py-1 text-[11px] font-light leading-4 text-[#7a5a12]">
          ამ პროდუქტს ზომა არ აქვს მითითებული, ამიტომ ჯგუფშიც უზომოდ დარჩება —
          ზომა ზემოთ, „size" ველში შეიტანეთ.
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">ჯგუფის გასაღები</span>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="noah ზეწარი"
            maxLength={80}
            className="h-8 w-64 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
          />
        </label>
        <button
          onClick={() => void send({ action: "group.set", group: draft })}
          disabled={busy || draft.trim().length < 2 || draft.trim() === (group ?? "")}
          className="ad-button ad-button-secondary"
        >
          შენახვა
        </button>
        {group && (
          <button
            onClick={() => void send({ action: "group.clear" })}
            disabled={busy}
            className="text-[11px] font-light underline underline-offset-2 text-black/60"
          >
            ჯგუფიდან ამოღება
          </button>
        )}
      </div>

      {group && (
        <>
          <p className="mt-4 text-[12px]">
            <span className="font-medium">ჯგუფში:</span> {members.length} პროდუქტი
            <span className="ml-2 text-black/55">· საიტზე ხილული ზომები: {visibleSizes.size}</span>
            {visibleSizes.size < 2 && siblings.length > 0 && (
              <span className="ml-2 text-[#7a5a12]">
                ⚠︎ ზომის არჩევანისთვის საჭიროა მინიმუმ ორი განსხვავებული ზომა ხილულ და აქტიურ ვარიანტებზე.
              </span>
            )}
            {siblings.length === 0 && (
              <span className="ml-2 text-black/55">
                — მარტო ერთი პროდუქტია, საიტზე არჩევანი არ გამოჩნდება
              </span>
            )}
          </p>
          <ul className="mt-2 space-y-1">
            {members.map((m) => (
              <li key={m.sku} className="flex flex-wrap items-center gap-3 text-[12px]">
                <span className="w-20 shrink-0 font-light text-black/55">{m.barcode ?? "—"}</span>
                <span className="min-w-0 flex-1 truncate">{m.name_ka}</span>
                <span className="font-medium">
                  {(m.size ?? "").trim() || <span className="font-light text-sale">ზომის გარეშე</span>}
                </span>
                <span className={m.visible?"text-[11px] text-green-700":"text-[11px] text-black/55"}>{m.visible?"ხილული":"დამალული / არააქტიური"}</span>
                {m.sku === sku ? (
                  <span className="text-[11px] font-light text-black/55">ეს პროდუქტი</span>
                ) : (
                  <Link
                    href={`/admin/products/${encodeURIComponent(m.sku)}`}
                    className="text-[11px] font-light underline underline-offset-2 text-black/60"
                  >
                    გახსნა
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {error && <p className="mt-3 text-[12px] text-sale">{error}</p>}
    </section>
  );
}
