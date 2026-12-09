"use client";
import { useState } from "react";
import { AdminAlert, AdminButton, AdminEmpty, AdminSearch, AdminSelect, AdminStatus, AdminTable } from "./ui/primitives";
import { AdminDialog } from "./ui/interactive";
import { PromotionEditor, type PromotionEdit } from "./PromotionEditor";
import { campaignState } from "@/lib/admin-content-ui";

const labels = {enabled:"ჩართული",scheduled:"დაგეგმილი",ended:"დასრულებული",disabled:"გამორთული"} as const;
const placements: Record<string,string> = {account:"ანგარიში",home:"მთავარი",product:"პროდუქტი"};
const date = (v:string|null) => v ? v.slice(0,10) : "—";

export function PromotionManager({promotions, canEdit, now}: {promotions:PromotionEdit[];canEdit:boolean;now:number}) {
  const [q,setQ]=useState("");
  const [filter,setFilter]=useState("all");
  const [editing,setEditing]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  const selected=promotions.find(p=>p.id===editing);
  const rows=promotions.filter(p=>[p.title_ka,p.code,p.body_ka??""].some(v=>v.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))&&(filter==="all"||campaignState(p,now)===filter));
  const close=()=>{if(!busy)setEditing(null);};
  return <div className="grid gap-4">
    {saved&&<AdminAlert tone="success">კამპანია შენახულია — საიტზე 5 წუთში აისახება.</AdminAlert>}
    <div className="ad-toolbar">
      <AdminSearch value={q} onChange={e=>setQ(e.target.value)} placeholder="კამპანია ან კოდი" label="კამპანიის ძიება"/>
      <AdminSelect id="campaign-filter" label="სტატუსი" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">ყველა</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</AdminSelect>
      {canEdit&&<AdminButton variant="primary" icon="plus" onClick={()=>{setSaved(false);setEditing("new");}}>ახალი კამპანია</AdminButton>}
    </div>
    {rows.length===0?<AdminEmpty title="კამპანია ვერ მოიძებნა"/>:<AdminTable label="კამპანიები" className="min-w-[780px]">
      <thead><tr><th>კამპანია</th><th>ფასდაკლება</th><th>პერიოდი</th><th>განთავსება</th><th>სტატუსი</th><th>ქმედება</th></tr></thead>
      <tbody>{rows.map(p=>{
        const state=campaignState(p,now);
        return <tr key={p.id}>
          <td><strong>{p.title_ka}</strong><div className="ad-hint">{p.code}</div>{p.body_ka&&<p className="ad-hint max-w-80 line-clamp-2">{p.body_ka}</p>}</td>
          <td>{p.discount_percent!==null?`${p.discount_percent}%`:p.discount_amount!==null?`${p.discount_amount} ₾`:"—"}</td>
          <td><div>{date(p.starts_at)}</div><div className="ad-hint">— {date(p.ends_at)}</div></td>
          <td>{p.placements.map(x=>placements[x]??x).join(", ")||"—"}</td>
          <td><AdminStatus tone={state==="enabled"?"success":state==="scheduled"?"info":"neutral"}>{labels[state]}</AdminStatus></td>
          <td><AdminButton icon={canEdit?"edit":undefined} onClick={()=>{setSaved(false);setEditing(p.id);}}>{canEdit?"შეცვლა":"ნახვა"}</AdminButton></td>
        </tr>;
      })}</tbody>
    </AdminTable>}
    <p className="ad-hint">{rows.length} / {promotions.length} კამპანია · სტატუსი ითვალისწინებს ჩართვის პარამეტრს და მითითებულ პერიოდს.</p>
    {editing!==null&&(selected||editing==="new")&&<AdminDialog open title={editing==="new"?"ახალი კამპანია":canEdit?"კამპანიის რედაქტირება":"კამპანიის დეტალები"} onDismiss={close} dismissDisabled={busy} drawer>
      <PromotionEditor key={editing} promotion={selected} readOnly={!canEdit} onBusy={setBusy} onSaved={()=>{setSaved(true);setEditing(null);}} onCancel={close}/>
    </AdminDialog>}
  </div>;
}
