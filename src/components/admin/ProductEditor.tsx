"use client";

import { AdminButton, AdminInput, AdminTextarea, AdminStatus, AdminAlert } from "./ui/primitives";
import { useAdminToast } from "./ui/interactive";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { OVERRIDABLE_FIELDS, type OverridableField } from "@/lib/overrides";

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
export function ProductEditor({ sku, fields }: { sku: string; fields: FieldState[] }) {
  const router = useRouter();
  const notify = useAdminToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Record<OverridableField, string>>>({});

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
      setDraft(old => { const next = {...old}; delete next[mark as OverridableField]; return next; });
      notify("მონაცემი შენახულია", "success");
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(null);
    }
  };

  return <div className="grid gap-4">
    <div><h2 className="ad-card-title">პროდუქტის ინფორმაცია</h2><p className="ad-hint">შენახული შესწორება იმპორტის მნიშვნელობას გადაფარავს. თითოეული ველი ცალკე ინახება.</p></div>
    {error && <AdminAlert tone="danger">{error}</AdminAlert>}
    <div className="ad-editor-grid">
      {OVERRIDABLE_FIELDS.map(field => {
        const state = fields.find(f=>f.field===field);
        if (!state) return null;
        const current = state.override ?? state.base ?? "";
        const value = draft[field] ?? current;
        const long = ["description_ka","seo_description"].includes(field);
        const props = {id:"product-"+field,label:FIELD_LABEL[field],value,disabled:busy!==null,onChange:(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>)=>setDraft(d=>({...d,[field]:e.target.value}))};
        return <section key={field} className={`ad-field-card${long ? " ad-field-wide" : ""}`}>
          {long ? <AdminTextarea {...props} rows={4}/> : <AdminInput {...props}/>}
          <div className="ad-toolbar"><AdminStatus tone={state.override!==null?"info":"neutral"}>{state.override!==null?"ხელით შესწორებული":"იმპორტირებული"}</AdminStatus>{busy===field && <span className="ad-hint">ინახება…</span>}</div>
          <details className="ad-import-value"><summary>ERP / იმპორტის მნიშვნელობა</summary><p>{state.base ?? "—"}</p></details>
          {state.drift && <AdminAlert tone="warning">იმპორტში შეიცვალა: „{state.drift.was ?? "—"}“ → „{state.drift.now ?? "—"}“. თქვენი ვერსია ისევ ძალაშია.</AdminAlert>}
          <div className="ad-actions">
            <AdminButton variant="primary" disabled={busy!==null || !value.trim() || (state.override!==null ? value.trim()===state.override.trim() : draft[field]===undefined)} onClick={()=>void send({action:"override",field,value},field)}>შენახვა</AdminButton>
            {state.override!==null && <AdminButton variant="ghost" disabled={busy!==null} onClick={()=>void send({action:"restore",field},field)}>იმპორტის დაბრუნება</AdminButton>}
          </div>
        </section>;
      })}
    </div>
  </div>;
}
