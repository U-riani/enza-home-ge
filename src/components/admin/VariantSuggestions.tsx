"use client";

import { AdminSearch, AdminEmpty, AdminButton, AdminAlert, AdminStatus, AdminTable, AdminIcon } from "./ui/primitives";
import { AdminDialog } from "./ui/interactive";
import { VariantList } from "./ui/VariantList";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { matchesVariantSearch, resolveVariantSelection } from "@/lib/variant-workspace";

export type SuggestedFamily = {
  group: string;
  members: { sku: string; name: string; size: string }[];
  existing: string[];
};

export function VariantSuggestions({ families }: { families: SuggestedFamily[] }) {
  const router=useRouter();
  const [refreshing,startRefresh]=useTransition();
  const [query,setQuery]=useState("");
  const [selected,setSelected]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [message,setMessage]=useState<string|null>(null);
  const [confirming,setConfirming]=useState<string|null>(null);
  const locked=busy||refreshing;
  const rows=families.filter(f=>matchesVariantSearch(f.group,f.members,query)).map(f=>({...f,key:f.group}));
  const active=resolveVariantSelection(rows,selected);
  const pending=families.find(f=>f.group===confirming);

  const confirm=async(f:SuggestedFamily)=>{
    if(locked)return;
    setBusy(true);setError(null);setMessage(null);
    try{
      const res=await fetch("/api/admin/products/variants",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({group:f.group,skus:f.members.map(m=>m.sku)})});
      const data=await res.json() as {ok?:boolean;written?:number;error?:string};
      if(!res.ok||!data.ok){setError(data.error??"ვერ შეინახა.");return;}
      const count=`${data.written??f.members.length} პროდუქტი`;
      setMessage(`დადასტურდა — ${f.group} · ${count}`);setConfirming(null);
      startRefresh(()=>router.refresh());
    }catch{setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");}
    finally{setBusy(false);}
  };
  return <div className="grid gap-3">
    {message&&<AdminAlert tone="success">{message}</AdminAlert>}
    {error&&!confirming&&<AdminAlert tone="danger">{error}</AdminAlert>}
    {refreshing&&<p role="status" className="ad-hint">მონაცემები ახლდება…</p>}
    {families.length===0?<AdminEmpty title="შემოთავაზებები არ არის" description="ყველა შემოთავაზება დადასტურებულია ან პროდუქტების სახელები ზომებით არ იყოფა."/>:
      <div className="ad-variant-layout">
        <aside className="ad-variant-sidebar" aria-label="შემოთავაზებები">
          <h2 className="ad-card-title">შემოთავაზებები</h2>
          <AdminSearch value={query} disabled={locked} onChange={e=>{setQuery(e.target.value);setError(null);}} placeholder="ოჯახი, პროდუქტი ან SKU" label="შემოთავაზებების ძიება"/>
          <p className="ad-hint">{rows.length} შემოთავაზება</p>
          <VariantList items={rows.map(f=>({key:f.group,label:f.group,count:f.members.length,warning:f.existing.length?"უკვე დაჯგუფებული წევრები":undefined}))} selected={active?.group} disabled={locked} onSelect={key=>{setSelected(key);setError(null);}} emptyTitle="შემოთავაზება ვერ მოიძებნა"/>
        </aside>
        <section className="ad-variant-detail" aria-label="შემოთავაზების დეტალები">
          {!active?<AdminEmpty title="შემოთავაზება ვერ მოიძებნა"/>:<>
            <div className="ad-toolbar"><div className="min-w-0"><h2 className="ad-card-title break-words">{active.group}</h2><p className="ad-hint">{active.members.length} პროდუქტი · განსხვავებული ზომები</p></div><AdminStatus tone="info">შემოთავაზება</AdminStatus></div>
            {active.existing.length>0&&<AdminAlert tone="warning">ნაწილი უკვე სხვა ჯგუფშია: {active.existing.join(", ")}. დადასტურება მათ ამ გასაღებზე გადაიტანს.</AdminAlert>}
            <AdminTable label="შემოთავაზებული პროდუქტები" className="min-w-[450px]"><thead><tr><th>პროდუქტი / SKU</th><th>ზომა</th><th>ქმედება</th></tr></thead><tbody>{active.members.map(m=><tr key={m.sku}><td><strong>{m.name}</strong><div className="ad-hint">{m.sku}</div></td><td>{m.size}</td><td><Link href={`/admin/products/${encodeURIComponent(m.sku)}`} className="ad-button ad-button-secondary ad-button-icon" aria-label={`პროდუქტის გახსნა: ${m.sku}`} title="პროდუქტის გახსნა"><AdminIcon name="edit"/></Link></td></tr>)}</tbody></AdminTable>
            <div className="ad-actions"><AdminButton variant="primary" icon="check" disabled={locked} onClick={()=>{setError(null);setConfirming(active.group);}}>დადასტურება ({active.members.length})</AdminButton></div>
          </>}
        </section>
      </div>}
    <AdminDialog open={confirming!==null} title="შემოთავაზების დადასტურება" onDismiss={()=>{setConfirming(null);setError(null);}} dismissDisabled={locked}
      footer={<><AdminButton disabled={locked} onClick={()=>{setConfirming(null);setError(null);}}>გაუქმება</AdminButton><AdminButton variant="primary" disabled={locked||!pending} onClick={()=>{if(pending)void confirm(pending);}}>{busy?"ინახება…":"დადასტურება"}</AdminButton></>}>
      {pending&&<div className="grid gap-3"><p><strong>{pending.group}</strong> · {pending.members.length} პროდუქტი</p>{pending.existing.length>0?<AdminAlert tone="warning">უკვე დაჯგუფებული წევრები გადაინაცვლებენ ამ ჯგუფში: {pending.existing.join(", ")}</AdminAlert>:<AdminAlert>შეიქმნება ან განახლდება ზომების ჯგუფი. პროდუქტების მონაცემები უცვლელი დარჩება.</AdminAlert>}{error&&<AdminAlert tone="danger">{error}</AdminAlert>}</div>}
    </AdminDialog>
  </div>;
}
