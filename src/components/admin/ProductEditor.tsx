"use client";

import { AdminButton, AdminInput, AdminTextarea, AdminStatus, AdminAlert } from "./ui/primitives";
import { useAdminToast } from "./ui/interactive";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { OVERRIDABLE_FIELDS, OVERRIDE_MAX, type OverridableField } from "@/lib/overrides";

/** What each field is called on screen. The key is the database's. */
const FIELD_LABEL: Record<OverridableField, string> = {
  name_ka: "სახელი",
  subtitle_ka: "ქვესათაური",
  description_ka: "აღწერა",
  brand: "ბრენდი",
  material: "მასალა",
  colour_ka: "ფერი (ტექსტი)",
  size: "ზომა",
  badge_ka: "ნიშანი",
  seo_title: "SEO სათაური",
  seo_description: "SEO აღწერა",
};

export type FieldState = {
  field: OverridableField;
  base: string | null;
  override: string | null;
  /** set when the imports moved the base after the correction was made */
  drift: { was: string | null; now: string | null } | null;
};

/**
 * One product, in two columns: what the imports wrote, and what a person
 * decided instead (owner's item 2).
 *
 * The left column is never editable. It is the ERP's and the spreadsheet's
 * answer, and seeing it beside the correction is the whole point — an editor
 * that showed only the final value would make it impossible to tell a
 * deliberate correction from a stale import.
 */
export function ProductEditor({ sku, fields, updatedAt }: { sku: string; fields: FieldState[]; updatedAt:string|null }) {
  const router = useRouter();
  const notify = useAdminToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Record<OverridableField, string>>>({});
  const [editVersion,setEditVersion]=useState<string|null>(updatedAt);

  const send = async (body: Record<string, unknown>, mark: string) => {
    setBusy(mark);
    setError(null);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(sku)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      setDraft(old => { if(mark==="all")return {};const next = {...old}; delete next[mark as OverridableField]; return next; });
      notify("მონაცემი შენახულია", "success");
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(null);
    }
  };

  const changes=Object.fromEntries(Object.entries(draft).filter((entry):entry is [string,string]=>typeof entry[1]==="string"&&entry[1].trim()!==(fields.find(f=>f.field===entry[0])?.override??fields.find(f=>f.field===entry[0])?.base??"").trim()));
  const invalid=Object.values(changes).some(v=>!v.trim()||v.trim().length>OVERRIDE_MAX);
  return <div className="grid gap-4">
    <div><h2 className="ad-card-title">პროდუქტის ინფორმაცია</h2><p className="ad-hint">შეცვალეთ საჭირო ველები და შეინახეთ ერთად. იმპორტის მნიშვნელობები ხელმისაწვდომია დეტალებში.</p></div>
    {error && <AdminAlert tone="danger">{error}</AdminAlert>}
    <div className="ad-editor-grid">
      {OVERRIDABLE_FIELDS.map(field => {
        const state = fields.find(f=>f.field===field);
        if (!state) return null;
        const current = state.override ?? state.base ?? "";
        const value = draft[field] ?? current;
        const long = ["description_ka","seo_description"].includes(field);
        const props = {id:"product-"+field,label:FIELD_LABEL[field],value,disabled:busy!==null,onChange:(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>)=>{if(!Object.keys(draft).length)setEditVersion(updatedAt);setDraft(d=>({...d,[field]:e.target.value}));}};
        return <section key={field} className={`ad-field-card${long ? " ad-field-wide" : ""}`}>
          {long ? <AdminTextarea {...props} rows={4}/> : <AdminInput {...props}/>}
          <details className="ad-import-value"><summary>იმპორტის მნიშვნელობა / ისტორია</summary><p>{state.base ?? "—"}</p><AdminStatus tone={state.override!==null?"info":"neutral"}>{state.override!==null?"ხელით შესწორებული":"იმპორტირებული"}</AdminStatus>{state.override!==null&&<AdminButton variant="ghost" disabled={busy!==null} onClick={()=>{if(window.confirm("დავაბრუნოთ იმპორტის მნიშვნელობა?"))void send({action:"restore",field},field);}}>იმპორტის დაბრუნება</AdminButton>}</details>
          {state.drift && <AdminAlert tone="warning">იმპორტში შეიცვალა: „{state.drift.was ?? "—"}“ → „{state.drift.now ?? "—"}“. თქვენი ვერსია ისევ ძალაშია.</AdminAlert>}
        </section>;
      })}
    </div>
    {Object.keys(draft).length>0&&editVersion!==updatedAt&&<AdminAlert tone="warning">პროდუქტი განახლდა. გააუქმეთ შეუნახავი ცვლილებები და გადაამოწმეთ მონაცემები.</AdminAlert>}
    {invalid&&<AdminAlert tone="warning">შესაცვლელი მნიშვნელობა უნდა იყოს 1–{OVERRIDE_MAX} სიმბოლო. ცარიელი შესწორებისთვის გამოიყენეთ იმპორტის დაბრუნება.</AdminAlert>}
    <div className="flex flex-wrap items-center gap-3"><AdminButton variant="primary" disabled={busy!==null||invalid||editVersion!==updatedAt||!Object.keys(changes).length} onClick={()=>void send({action:"override.batch",changes,expectedUpdatedAt:editVersion},"all")}>{busy==="all"?"ინახება…":"ცვლილებების შენახვა"}</AdminButton><AdminButton disabled={busy!==null||!Object.keys(draft).length} onClick={()=>setDraft({})}>ცვლილებების გაუქმება</AdminButton><span className="ad-hint">{Object.keys(changes).length} შეცვლილი ველი</span></div>
  </div>;
}
