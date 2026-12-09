"use client";

import { AdminInput, AdminTextarea, AdminCheckbox, AdminButton, AdminAlert } from "./ui/primitives";
import { useState, useId } from "react";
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
export function PromotionEditor({ promotion, readOnly=false, onSaved, onCancel, onBusy }: { promotion?: PromotionEdit; readOnly?:boolean; onSaved?:()=>void; onCancel?:()=>void; onBusy?:(busy:boolean)=>void }) {
  const router = useRouter();
  const prefix=useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [places, setPlaces] = useState<string[]>(promotion?.placements ?? []);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if(readOnly||busy)return;
    setBusy(true);onBusy?.(true);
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
      onSaved?.();
    } catch(e){setError(e instanceof Error?e.message:"კავშირი ვერ შედგა.");} finally {
      setBusy(false);onBusy?.(false);
    }
  };

  const date = (v: string | null) => (v ? v.slice(0, 10) : "");

  return <form onSubmit={submit} className="grid gap-4">
    <fieldset disabled={busy||readOnly} className="grid gap-4 sm:grid-cols-2">
      <AdminInput id={prefix+"title"} className="sm:col-span-2" label="სათაური *" name="title" defaultValue={promotion?.title_ka??""} required/>
      <AdminTextarea id={prefix+"body"} className="sm:col-span-2" label="ტექსტი" name="body" defaultValue={promotion?.body_ka??""} rows={3}/>
      <AdminInput id={prefix+"code"} label="კოდი" name="code" placeholder="summer-10" defaultValue={promotion?.code??""} readOnly={Boolean(promotion)}/>
      <div className="sm:col-span-2 ad-hint">ფასდაკლება — შეავსეთ პროცენტი ან თანხა, არა ორივე ერთად.</div>
      <AdminInput id={prefix+"percent"} label="პროცენტი (%)" name="percent" defaultValue={promotion?.discount_percent??""} inputMode="numeric" placeholder="10"/>
      <AdminInput id={prefix+"amount"} label="თანხა (₾)" name="amount" defaultValue={promotion?.discount_amount??""} inputMode="decimal" placeholder="100"/>
      <AdminInput id={prefix+"starts"} label="დაწყება" name="starts" type="date" defaultValue={date(promotion?.starts_at??null)}/>
      <AdminInput id={prefix+"ends"} label="დასრულება" name="ends" type="date" defaultValue={date(promotion?.ends_at??null)}/>
      <div className="sm:col-span-2 border-t border-line pt-3 grid gap-2">
        <p className="ad-label">განთავსება</p>
        {PLACEMENTS.map(([value,label])=><AdminCheckbox key={value} checked={places.includes(value)} label={label} onChange={e=>setPlaces(p=>e.target.checked?[...p,value]:p.filter(x=>x!==value))}/>)}
      </div>
      <div className="sm:col-span-2 border-t border-line pt-3"><AdminCheckbox name="active" defaultChecked={promotion?.is_active??false} label="კამპანია ჩართულია"/></div>
    </fieldset>
    {error&&<AdminAlert tone="danger">{error}</AdminAlert>}
    {saved&&<AdminAlert tone="success">შენახულია — საიტზე 5 წუთში აისახება.</AdminAlert>}
    <div className="ad-actions">
      {onCancel&&<AdminButton onClick={onCancel} disabled={busy}>{readOnly?"დახურვა":"გაუქმება"}</AdminButton>}
      {!readOnly&&<AdminButton type="submit" variant="primary" disabled={busy}>{busy?"ინახება…":promotion?"შენახვა":"კამპანიის შექმნა"}</AdminButton>}
    </div>
  </form>;
}
