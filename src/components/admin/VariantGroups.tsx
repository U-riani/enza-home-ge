"use client";

import { AdminButton, AdminSearch, AdminCard, AdminEmpty, AdminAlert, AdminStatus, AdminInput, AdminSelect, AdminTable, AdminIcon } from "./ui/primitives";
import { AdminDialog } from "./ui/interactive";
import { VariantList } from "./ui/VariantList";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { VariantGroupView } from "@/lib/products-admin";
import { formatMoney } from "@/lib/format";
import { matchesVariantSearch, hasVariantWarnings, resolveVariantSelection } from "@/lib/variant-workspace";

/** Manage one existing family at a time; the server still owns all mutations. */
export function VariantGroups({ groups }: { groups: VariantGroupView[] }) {
  const router=useRouter();
  const [refreshing,startRefresh]=useTransition();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [message,setMessage]=useState<string|null>(null);
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("all");
  const [selected,setSelected]=useState<string|null>(null);
  const [sku,setSku]=useState<Record<string,string>>({});
  const [detach,setDetach]=useState<{sku:string;name:string;group:string}|null>(null);
  const locked=busy||refreshing;
  const rows=groups.filter(g=>matchesVariantSearch(g.key,g.members,query)&&(filter!=="warnings"||hasVariantWarnings(g)));
  const active=resolveVariantSelection(rows,selected);
  const warnings=groups.filter(hasVariantWarnings).length;
  const choose=(key:string)=>{setSelected(key);setError(null);setMessage(null);};

  const send=async(body:Record<string,unknown>,group:string,success:string)=>{
    if(locked)return;
    setSelected(group);setBusy(true);setError(null);setMessage(null);
    try{
      const res=await fetch("/api/admin/products/variants",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const data=await res.json() as {ok?:boolean;error?:string};
      if(!res.ok||!data.ok){setError(data.error??"ვერ შეინახა.");return;}
      setDetach(null);setMessage(success);
      if(body.action==="attach")setSku(s=>({...s,[group]:""}));
      startRefresh(()=>router.refresh());
    }catch{setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");}
    finally{setBusy(false);}
  };

  if(groups.length===0)return <div className="grid gap-3">{message&&<AdminAlert tone="success">{message}</AdminAlert>}<AdminEmpty title="ჯგუფი ჯერ არ არის" description="გამოიყენეთ შემოთავაზებები ან ავტომატური დაჯგუფება."/></div>;
  return <div className="grid gap-3">
    {message&&<AdminAlert tone="success">{message}</AdminAlert>}
    {error&&!detach&&<AdminAlert tone="danger">{error}</AdminAlert>}
    {refreshing&&<p role="status" className="ad-hint">მონაცემები ახლდება…</p>}
    <div className="ad-variant-layout">
      <aside className="ad-variant-sidebar" aria-label="არსებული ჯგუფები">
        <h2 className="ad-card-title">ჯგუფები</h2>
        <AdminSearch value={query} disabled={locked} onChange={e=>{setQuery(e.target.value);setError(null);setMessage(null);}} placeholder="ჯგუფი, პროდუქტი ან SKU" label="ჯგუფების ძიება"/>
        <AdminSelect id="variant-warning-filter" label="ფილტრი" value={filter} disabled={locked} onChange={e=>{setFilter(e.target.value);setError(null);setMessage(null);}}>
          <option value="all">ყველა ჯგუფი ({groups.length})</option>
          <option value="warnings">გაფრთხილებით ({warnings})</option>
        </AdminSelect>
        <p className="ad-hint">{rows.length} / {groups.length} ჯგუფი</p>
        <VariantList items={rows.map(g=>({key:g.key,label:g.key,count:g.members.length,warning:hasVariantWarnings(g)?"საჭიროებს შემოწმებას":undefined}))} selected={active?.key} disabled={locked} onSelect={choose}/>
      </aside>
      <section className="ad-variant-detail" aria-label="ჯგუფის დეტალები">
        {!active?<AdminEmpty title="ჯგუფი ვერ მოიძებნა" description="შეცვალეთ ძიება ან ფილტრი."/>:<>
          <div className="ad-toolbar">
            <div className="min-w-0"><h2 className="ad-card-title break-words">{active.key}</h2><p className="ad-hint">{active.members.length} პროდუქტი ჯგუფში</p></div>
            <AdminStatus tone={hasVariantWarnings(active)?"warning":"neutral"}>{hasVariantWarnings(active)?"საჭიროებს შემოწმებას":"ჯგუფი"}</AdminStatus>
          </div>
          {active.twins.length>0&&<AdminAlert tone="warning">{active.twins.length} პროდუქტი ვერ გაირჩევა ზომისა და ფერის არჩევით. კატალოგში ისინი ცალკე ბარათებად რჩებიან.</AdminAlert>}
          {active.priceSpread>=1.25&&<AdminAlert tone="warning">ფასების სხვაობა {active.priceSpread.toFixed(1)}× — შეამოწმეთ, ნამდვილად ერთი პროდუქტის ვარიანტებია თუ არა.</AdminAlert>}
          <AdminTable label="ჯგუფის პროდუქტები" className="min-w-[720px]">
            <thead><tr><th>პროდუქტი / SKU</th><th>ზომა</th><th>ფერი</th><th>ფასი</th><th>სტატუსი</th><th>ქმედება</th></tr></thead>
            <tbody>{active.members.map(m=><tr key={m.sku}>
              <td><strong className="break-words">{m.name}</strong><div className="ad-hint">{m.sku}</div></td>
              <td>{m.size||"—"}</td><td>{m.colour||"—"}</td><td className="whitespace-nowrap">{m.price===null?"—":formatMoney(m.price)}</td>
              <td><div className="grid justify-items-start gap-1"><AdminStatus tone={m.visible?"success":"neutral"}>{m.visible?"ხილული":"დამალული"}</AdminStatus>{active.twins.includes(m.sku)&&<AdminStatus tone="warning">ვერ გაირჩევა</AdminStatus>}</div></td>
              <td><div className="ad-actions"><Link href={`/admin/products/${encodeURIComponent(m.sku)}`} className="ad-button ad-button-secondary ad-button-icon" aria-label={`შესწორება: ${m.sku}`} title="შესწორება"><AdminIcon name="edit"/></Link>
                <AdminButton variant="danger" icon="close" iconOnly disabled={locked} aria-label={`ჯგუფიდან მოხსნა: ${m.sku}`} title="ჯგუფიდან მოხსნა" onClick={()=>{setError(null);setDetach({sku:m.sku,name:m.name,group:active.key});}}/>
              </div></td>
            </tr>)}</tbody>
          </AdminTable>
          <form className="ad-variant-add" onSubmit={e=>{e.preventDefault();const value=(sku[active.key]??"").trim();if(value.length>=2)void send({action:"attach",sku:value,group:active.key},active.key,`SKU ${value} დაემატა ჯგუფს.`);}}>
            <h3 className="font-semibold text-[13px]">პროდუქტის დამატება ჯგუფში</h3>
            <div className="ad-variant-add-row"><AdminInput id="variant-attach-sku" label="SKU" value={sku[active.key]??""} disabled={locked} onChange={e=>setSku(s=>({...s,[active.key]:e.target.value}))} placeholder="შეიყვანეთ SKU" required/>
              <AdminButton type="submit" variant="primary" icon="plus" disabled={locked||(sku[active.key]??"").trim().length<2}>დამატება</AdminButton>
            </div>
            <p className="ad-hint">SKU-ს ნახავთ პროდუქტის შესწორების გვერდზე. თუ პროდუქტი სხვა ჯგუფშია, მიბმა გადაიტანს ამ ჯგუფში.</p>
          </form>
        </>}
      </section>
    </div>
    <AdminDialog open={detach!==null} title="პროდუქტის ჯგუფიდან მოხსნა" onDismiss={()=>{setDetach(null);setError(null);}} dismissDisabled={locked}
      footer={<><AdminButton disabled={locked} onClick={()=>{setDetach(null);setError(null);}}>გაუქმება</AdminButton><AdminButton variant="danger" disabled={locked||!detach} onClick={()=>{if(detach)void send({action:"detach",sku:detach.sku},detach.group,`SKU ${detach.sku} მოიხსნა ჯგუფიდან.`);}}>{busy?"ინახება…":"მოხსნა"}</AdminButton></>}>
      {detach&&<div className="grid gap-3"><p><strong>{detach.name}</strong> · SKU {detach.sku}</p><AdminAlert tone="warning">პროდუქტი მოიხსნება ჯგუფიდან „{detach.group}“. პროდუქტი და მისი მონაცემები არ წაიშლება.</AdminAlert>{error&&<AdminAlert tone="danger">{error}</AdminAlert>}</div>}
    </AdminDialog>
  </div>;
}

/** Existing automatic grouping API, with a separate workspace and explicit confirmation. */
export function AutogroupButton({ grouped }: { grouped: number }) {
  const router=useRouter();
  const [refreshing,startRefresh]=useTransition();
  const [preview,setPreview]=useState<{families:number;products:number}|null>(null);
  const [result,setResult]=useState<string|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [confirming,setConfirming]=useState(false);
  const [busy,setBusy]=useState(false);
  const locked=busy||refreshing;

  const run=async(dry:boolean)=>{
    if(locked)return;
    setBusy(true);setError(null);setResult(null);setPreview(null);
    try{
      const res=await fetch("/api/admin/products/variants",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"autogroup",...(dry?{sku:"dry"}:{})})});
      const data=await res.json() as {ok?:boolean;families?:number;products?:number;error?:string};
      if(!res.ok||!data.ok){setError(data.error??"ვერ შესრულდა.");return;}
      const counts={families:data.families??0,products:data.products??0};
      if(dry)setPreview(counts);
      else{setConfirming(false);setResult(`დაჯგუფება დასრულდა — ახალი ჯგუფი: ${counts.families} · პროდუქტი: ${counts.products}`);startRefresh(()=>router.refresh());}
    }catch{setError("კავშირი ვერ შედგა.");}
    finally{setBusy(false);}
  };
  return <div className="grid gap-4">
    <AdminCard title="ავტომატური დაჯგუფება">
      <p className="ad-hint max-w-[760px]">ერთნაირი სახელის მქონე პროდუქტებს აჯგუფებს მხოლოდ მაშინ, როცა ისინი ერთ კატეგორია-ქვეკატეგორიაშია, ყველას აქვს ზომა ან ფერი და არც ერთი ორი ერთნაირი არ არის. ხელით შექმნილ ჯგუფებს არ გადააწერს.</p>
      <div className="ad-toolbar mt-4"><span>ახლა დაჯგუფებულია <strong>{grouped}</strong> პროდუქტი</span><div className="ad-actions"><AdminButton icon="search" disabled={locked} onClick={()=>void run(true)}>შემოწმება</AdminButton><AdminButton variant="primary" disabled={locked} onClick={()=>{setError(null);setConfirming(true);}}>გაშვება</AdminButton></div></div>
      {busy&&<p role="status" className="ad-hint mt-3">მუშავდება…</p>}
    </AdminCard>
    {preview&&<AdminCard title="შემოწმების შედეგი"><div className="ad-import-stats"><div className="ad-import-stat"><p className="ad-hint">ახალი ჯგუფები</p><strong className="text-xl">{preview.families}</strong></div><div className="ad-import-stat"><p className="ad-hint">დასაჯგუფებელი პროდუქტები</p><strong className="text-xl">{preview.products}</strong></div></div><p className="ad-hint mt-3">{preview.products?"შემოწმება მონაცემებს არ ცვლის. გაშვებისას მონაცემები ხელახლა მოწმდება.":"ახალი დასაჯგუფებელი არაფერია."}</p></AdminCard>}
    {result&&<AdminAlert tone="success">{result}</AdminAlert>}
    {error&&!confirming&&<AdminAlert tone="danger">{error}</AdminAlert>}
    <AdminDialog open={confirming} title="ავტომატური დაჯგუფების გაშვება" onDismiss={()=>{setConfirming(false);setError(null);}} dismissDisabled={locked}
      footer={<><AdminButton disabled={locked} onClick={()=>{setConfirming(false);setError(null);}}>გაუქმება</AdminButton><AdminButton variant="primary" disabled={locked} onClick={()=>void run(false)}>{busy?"მუშავდება…":"დადასტურება"}</AdminButton></>}>
      <AdminAlert tone="warning">ავტომატური დაჯგუფება შეცვლის კატალოგს. არსებული ხელით შექმნილი ჯგუფები არ შეიცვლება. გავაგრძელოთ?</AdminAlert>{error&&<AdminAlert tone="danger">{error}</AdminAlert>}
    </AdminDialog>
  </div>;
}
