"use client";

import { AdminButton, AdminSearch, AdminCard, AdminEmpty, AdminAlert } from "./ui/primitives";
import { useState } from "react";
import Link from "next/link";
import type { VariantGroupView } from "@/lib/products-admin";
import { formatMoney } from "@/lib/format";

/**
 * The variant families that exist, and the two things the owner does to them
 * (owner's request, 2026-11-14).
 *
 *   · ATTACH a product to a family — „the group already has four sizes, add
 *     the fifth". A SKU and one click; the product keeps everything else;
 *   · DETACH one that does not belong.
 *
 * WHAT THE SCREEN WARNS ABOUT, because both are invisible on the storefront:
 *
 *   · a member the pickers cannot single out. Two products with the same size
 *     AND the same colour are indistinguishable to a size/colour chip, so the
 *     listing keeps the second one as its own card — nothing is lost, but the
 *     family is not doing what the owner thinks it is. Measured on this
 *     catalogue, 201 of 390 name-stem families are in that state;
 *   · a family whose prices are far apart. A mirror at ₾399 beside a
 *     nightstand at ₾699 is two products that were named alike, not one in two
 *     colours. The screen flags it and the owner decides — nothing is undone
 *     automatically.
 */
export function VariantGroups({ groups }: { groups: VariantGroupView[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query,setQuery] = useState("");
  const [sku, setSku] = useState<Record<string, string>>({});

  const send = async (body: Record<string, unknown>, key: string) => {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch("/api/admin/products/variants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      // the whole screen is rebuilt from the catalogue: the family's members,
      // its warnings and the storefront's cards all change together
      window.location.reload();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(null);
    }
  };

  if (groups.length === 0) {
    return (
      <p className="border border-line p-4 text-[12px] font-light text-black/55">
        ჯგუფი ჯერ არ არის. ავტომატური დაჯგუფება ზემოთ ან ქვემოთ შემოთავაზებული
        ოჯახებიდან დაიწყეთ.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-[12px] text-sale">{error}</p>}

      <AdminSearch value={query} onChange={e=>setQuery(e.target.value)} placeholder="ჯგუფი, პროდუქტი ან SKU" label="ჯგუფების ძიება"/>
      {!groups.some(g=>[g.key,...g.members.flatMap(m=>[m.sku,m.name,m.size,m.colour])].some(v=>v.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))) && <AdminEmpty title="ჯგუფი ვერ მოიძებნა"/>}
      {groups.filter(g=>[g.key,...g.members.flatMap(m=>[m.sku,m.name,m.size,m.colour])].some(v=>v.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))).map((g) => {
        const twins = new Set(g.twins);
        const spread = g.priceSpread >= 1.25;
        return (
          <details key={g.key} className="ad-group">
            <summary className="ad-group-summary">
              <p className="text-[12px] font-semibold">{g.key}</p>
              <span className="text-[11px] font-light text-black/60">
                {g.members.length} პროდუქტი
              </span>
              {twins.size > 0 && (
                <span
                  title="ერთნაირი ზომა და ფერი — არჩევანი მათ ვერ გარჩევს, ამიტომ კატალოგში ცალკე ბარათად რჩებიან"
                  className="bg-[#fdf6e6] px-2 py-[2px] text-[10px] font-light text-[#7a5a12]"
                >
                  {twins.size} ვერ გაირჩევა
                </span>
              )}
              {spread && (
                <span
                  title="წევრების ფასები ერთმანეთისგან შორსაა — შეიძლება ეს ერთი ნივთი არ იყოს"
                  className="bg-[#fdf1f1] px-2 py-[2px] text-[10px] font-light text-sale"
                >
                  ფასები {g.priceSpread.toFixed(1)}×
                </span>
              )}
            </summary>

            <ul className="divide-y divide-line">
              {g.members.map((m) => (
                <li key={m.sku} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[12px]">
                  <span className="w-24 shrink-0 font-medium">{m.sku}</span>
                  <span className="min-w-0 flex-1 truncate font-light">{m.name}</span>
                  <span className="shrink-0 text-[11px] font-light text-black/60">
                    {m.size || "ზომის გარეშე"}
                    {m.colour && ` · ${m.colour}`}
                  </span>
                  <span className="w-20 shrink-0 text-right text-[11px] font-light text-black/60">
                    {m.price === null ? "ფასის გარეშე" : formatMoney(m.price)}
                  </span>
                  {twins.has(m.sku) && (
                    <span className="shrink-0 text-[10px] font-light text-[#7a5a12]">
                      ვერ გაირჩევა
                    </span>
                  )}
                  {!m.visible && (
                    <span className="shrink-0 text-[10px] font-light text-black/55">დამალული</span>
                  )}
                  <Link
                    href={`/admin/products/${encodeURIComponent(m.sku)}`}
                    className="shrink-0 text-[11px] underline underline-offset-2"
                  >
                    შესწორება
                  </Link>
                  <button
                    onClick={() => void send({ action: "detach", sku: m.sku }, m.sku)}
                    disabled={busy !== null}
                    className="shrink-0 text-[11px] font-light text-black/60 underline underline-offset-2"
                  >
                    მოხსნა
                  </button>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2">
              <span className="text-[11px] font-medium">ამ ჯგუფში დამატება:</span>
              <input
                value={sku[g.key] ?? ""}
                onChange={(e) => setSku((s) => ({ ...s, [g.key]: e.target.value }))}
                placeholder="SKU"
                className="ad-control !w-40" aria-label="ჯგუფში დასამატებელი SKU"
              />
              <button
                onClick={() => void send(
                  { action: "attach", sku: (sku[g.key] ?? "").trim(), group: g.key }, g.key,
                )}
                disabled={busy !== null || (sku[g.key] ?? "").trim().length < 2}
                className="ad-button ad-button-secondary"
              >
                მიბმა
              </button>
              <span className="text-[11px] font-light text-black/55">
                SKU-ს „პროდუქტის შესწორების" გვერდზე ნახავთ.
              </span>
            </div>
          </details>
        );
      })}
    </div>
  );
}

/**
 * Running the automatic grouping again.
 *
 * It is a button rather than something that happens on import, because it
 * writes to products and the owner should see the number before and after.
 * Idempotent and it never touches a hand-made group, so pressing it twice is
 * safe — the second press reports zero.
 */
export function AutogroupButton({ grouped }: { grouped: number }) {
  const [state, setState] = useState<string | null>(null);
  const [confirming,setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (dry: boolean) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/products/variants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "autogroup", ...(dry ? { sku: "dry" } : {}) }),
      });
      const data = (await res.json()) as
        { ok?: boolean; families?: number; products?: number; error?: string };
      if (!res.ok || !data.ok) { setState(data.error ?? "ვერ შესრულდა."); return; }
      if (dry) {
        setState(
          data.products
            ? `ახალი ოჯახი: ${data.families} · პროდუქტი: ${data.products}`
            : "ახალი დასაჯგუფებელი არაფერია.",
        );
      } else {
        window.location.reload();
      }
    } catch {
      setState("კავშირი ვერ შედგა.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminCard>
      <p className="text-[13px] font-semibold">ავტომატური დაჯგუფება</p>
      <p className="mt-1 max-w-[760px] text-[11px] font-light leading-5 text-black/60">
        ერთნაირი სახელის მქონე პროდუქტებს აჯგუფებს მხოლოდ მაშინ, როცა ისინი ერთ
        კატეგორია-ქვეკატეგორიაშია, ყველას აქვს ზომა ან ფერი, და არც ერთი ორი
        ერთნაირი არ არის. დანარჩენს ხელი არ ეხება — სახელით დაჯგუფება
        კატალოგის დიდ ნაწილს არასწორად შეაერთებდა. ხელით შექმნილ ჯგუფს არასოდეს
        გადააწერს, ამიტომ ხელახლა გაშვება უსაფრთხოა (იმპორტის შემდეგ სასარგებლოც).
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          onClick={() => void run(true)}
          disabled={busy}
          className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
        >
          შემოწმება
        </button>
        <button
          onClick={() => setConfirming(true)}
          disabled={busy}
          className="ad-button ad-button-primary"
        >
          გაშვება
        </button>
        <span className="text-[11px] font-light text-black/60">
          ახლა დაჯგუფებულია <strong className="font-medium text-black">{grouped}</strong> პროდუქტი
        </span>
        {state && <span className="text-[11px] font-light text-black/70">{state}</span>}
      </div>
      {confirming && <div className="mt-3 grid gap-2"><AdminAlert tone="warning">ავტომატური დაჯგუფება შეცვლის კატალოგს. არსებული ხელით შექმნილი ჯგუფები არ შეიცვლება. გავაგრძელოთ?</AdminAlert><div className="ad-actions"><AdminButton variant="primary" disabled={busy} onClick={()=>{setConfirming(false);void run(false);}}>დადასტურება</AdminButton><AdminButton disabled={busy} onClick={()=>setConfirming(false)}>გაუქმება</AdminButton></div></div>}
    </AdminCard>
  );
}
