"use client";
import { useEffect, useState } from "react";
import { AdminAlert, AdminButton, AdminInput, AdminTable } from "@/components/admin/ui/primitives";
import { approvalProblem, sameComposition, type ApprovedComposition } from "@/modules/catalogue/composition-review";
import type { ComponentDraft, DraftComponent, ErpItem } from "@/modules/catalogue/components";

const endpoint = "/api/admin/products/erp-mapping";
const compositionEndpoint = "/api/admin/products/erp-composition";
async function request(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "მოთხოვნა ვერ შესრულდა.");
  return data;
}
export function ProductErpMapping({ sku }: { sku: string }) {
  const [draft, setDraft] = useState<ComponentDraft | null>(null);
  const [saved, setSaved] = useState<ComponentDraft | null>(null);
  const [approved, setApproved] = useState<ApprovedComposition | null>(null);
  const [confirmApproval,setConfirmApproval]=useState(false);
  const [preview, setPreview] = useState<{captured_at:string|null; mapped:boolean; available:number|null; warehouses:{warehouse_id:string;name:string;complete_units:number}[]}|null>(null);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<{field:string; code:string}|null>(null);
  const [results, setResults] = useState<ErpItem[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setDraft(null); setSaved(null); setApproved(null); setConfirmApproval(false); setPreview(null); setError(""); setNotice(""); setResults([]); setSearched(false); setQuery(""); setGroup(null);
    request(compositionEndpoint + "?sku=" + encodeURIComponent(sku), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) {setDraft(data.draft);setSaved(data.draft);setApproved(data.approved);} })
      .catch(err => { if (!controller.signal.aborted) setError(String(err.message ?? err)); });
    return () => controller.abort();
  }, [sku, reload]);
  function change(components: DraftComponent[]) {
    setDraft(d => d ? { ...d, components } : d); setNotice(""); setPreview(null); setConfirmApproval(false);
  }
  async function search(code = query, field?: string) {
    setBusy(true); setError(""); setResults([]); setSearched(false); setGroup(field ? {field,code} : null); setQuery(code);
    try {
      const data = await request(endpoint + "?query=" + encodeURIComponent(code.trim()) + (field ? "&field=" + encodeURIComponent(field) : ""));
      setResults(data.items); setSearched(true);
    } catch (err) { setError(err instanceof Error ? err.message : "ძიება ვერ შესრულდა."); }
    finally { setBusy(false); }
  }
  async function checkStock() {
    setBusy(true); setError(""); setPreview(null);
    try {
      const data = await request(endpoint + "?preview=true&sku=" + encodeURIComponent(sku));
      setPreview(data.preview);
    } catch(err) { setError(err instanceof Error ? err.message : "მარაგი ვერ შემოწმდა."); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!draft) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await request(endpoint, {method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({sku,revision:draft.revision,components:draft.components.map(({erp_id,required_quantity})=>({erp_id,required_quantity}))})});
      setDraft(data.draft); setSaved(data.draft); setConfirmApproval(false); setPreview(null); setNotice("მონახაზი შენახულია.");
    } catch (err) { setError(err instanceof Error ? err.message : "ვერ შეინახა."); }
    finally { setBusy(false); }
  }
  const dirty=!!draft&&!!saved&&!sameComposition(draft.components,saved.components);
  const problem=saved?approvalProblem({draft:saved,approved}):"empty";
  const reasons={empty:"შეინახეთ სულ მცირე ერთი კომპონენტი.",source:"საჭიროა ERP-ის სრული წყაროს დადასტურება ყველა კომპონენტისთვის.",barcode:"ყველა კომპონენტს უნდა ჰქონდეს შტრიხკოდი.",unchanged:"შემადგენლობა უკვე დადასტურებულია."};
  async function approve(){
    if(!saved||dirty||problem||!confirmApproval||busy)return;
    setBusy(true);setError("");setNotice("");
    try{
      const data=await request(compositionEndpoint,{method:"POST",headers:{"Content-Type":"application/json","x-erp-composition":"1"},
        body:JSON.stringify({sku,expected:saved,expectedVersion:approved?.version??0})});
      setApproved(data.approved);setDraft(data.draft);setSaved(data.draft);setConfirmApproval(false);
      setNotice("შემადგენლობის ვერსია დადასტურებულია. გაყიდვების ლოგიკა არ შეცვლილა.");
    }catch(err){setError(err instanceof Error?err.message:"დადასტურება ვერ შესრულდა.");setConfirmApproval(false);}
    finally{setBusy(false);}
  }
  return <div className="space-y-4">
    <AdminAlert tone="warning">ERP შემადგენლობა — მონახაზი და დადასტურებული ვერსია ჯერ არ მოქმედებს მარაგზე, ფასზე ან შეკვეთებზე.</AdminAlert>
    {error && <AdminAlert tone="danger">{error}</AdminAlert>}
    {notice && <AdminAlert tone="success">{notice}</AdminAlert>}
    {!draft ? <AdminButton disabled={busy} onClick={()=>setReload(v=>v+1)}>თავიდან ჩატვირთვა</AdminButton> : <>
      <section className="border border-line p-3 space-y-2">
        <h3 className="text-sm font-semibold">დადასტურებული შემადგენლობა</h3>
        {approved?<><p className="text-sm">ვერსია {approved.version} · მონახაზი {approved.draft_revision} · {approved.approved_by} · {new Date(approved.approved_at).toLocaleString("ka-GE")}</p>
          <AdminTable label="დადასტურებული კომპონენტები"><thead><tr><th>კომპონენტი / ERP ID</th><th>შტრიხკოდი</th><th>რაოდენობა</th></tr></thead><tbody>{approved.components.map(c=><tr key={c.erp_id}><td>{c.name}<br/><small>{c.erp_id}</small></td><td>{c.barcode}</td><td>{c.required_quantity}</td></tr>)}</tbody></AdminTable>
          {saved&&!sameComposition(saved.components,approved.components)&&<AdminAlert tone="warning">შენახული მონახაზი ან ERP მონაცემები განსხვავდება დადასტურებული ვერსიისგან.</AdminAlert>}
        </>:<p className="text-sm">დადასტურებული ვერსია ჯერ არ არსებობს.</p>}
        {dirty?<p className="text-sm">ჯერ შეინახეთ ცვლილებები.</p>:problem&&<p className="text-sm">{reasons[problem]}</p>}
        <AdminButton disabled={busy||dirty||!!problem} onClick={()=>setConfirmApproval(true)}>შემადგენლობის დადასტურება</AdminButton>
        {confirmApproval&&<div className="border border-line p-2 space-y-2">
          <p className="text-sm">დადასტურდება შენახული მონახაზი {saved?.revision}, {saved?.components.length} კომპონენტი. შეამოწმეთ ყველა ნაწილი და რაოდენობა. წინა ვერსიები შენარჩუნდება.</p>
          <AdminButton variant="primary" disabled={busy||dirty||!!problem} onClick={()=>void approve()}>ვადასტურებ</AdminButton>{" "}
          <AdminButton disabled={busy} onClick={()=>setConfirmApproval(false)}>გაუქმება</AdminButton>
        </div>}
      </section>
      <p className="text-sm">SKU: {sku} · {draft.components.length === 0 ? "ბმული არ არის" : draft.components.length === 1 && draft.components[0].required_quantity === 1 ? "მარტივი პროდუქტი" : "კომპოზიტური პროდუქტი"}</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault(); if(query.trim()&&!busy) void search();}}>
        <AdminInput id="erp-query" label="ERP ძიება" placeholder="შტრიხკოდი, internal_code, secondary_barcode, ID" value={query} onChange={e=>setQuery(e.target.value)} maxLength={200} disabled={busy}/>
        <AdminButton type="submit" icon="search" disabled={busy||!query.trim()}>ძიება</AdminButton>
      </form>
      {group && <AdminAlert tone="info">ჯგუფი: {group.field} = {group.code}. გადაამოწმეთ შემადგენლობა და რაოდენობები — ავტომატურად არ ინახება.</AdminAlert>}
      {searched && results.length===0 && <p className="text-sm">ზუსტი დამთხვევა ვერ მოიძებნა.</p>}
      {results.length>0 && <div className="space-y-2">
        {results.length===100 && <AdminAlert tone="warning">ნაჩვენებია პირველი 100 დამთხვევა. დააზუსტეთ კოდი.</AdminAlert>}
        {results.map(item=><div key={item.erp_id} className="flex flex-wrap items-center justify-between gap-2 border border-line p-2">
          <div><strong>{item.name}</strong><p className="text-xs">ID: {item.erp_id} · შტრიხკოდი: {item.barcode??"—"} · არტიკული (internal_code): {item.internal_code??"—"} · დამატებითი ჯგუფი: {item.secondary_barcode??"—"} · Master ID: {item.master_product_id??"—"}</p></div>
          <div className="flex flex-wrap gap-2">
            {item.source_present===false && <span className="text-xs text-red-700">წყაროში აღარ არის</span>}
            {item.internal_code && <AdminButton disabled={busy} onClick={()=>void search(item.internal_code!,"internal_code")}>არტიკულის ჯგუფი</AdminButton>}
            {item.secondary_barcode && <AdminButton disabled={busy} onClick={()=>void search(item.secondary_barcode!,"secondary_barcode")}>დამატებითი ჯგუფი</AdminButton>}
            {item.master_product_id && <AdminButton disabled={busy} onClick={()=>void search(item.master_product_id!,"master_product_id")}>Master ჯგუფი</AdminButton>}
            <AdminButton icon="plus" disabled={busy||item.source_present===false||draft.components.length>=100||draft.components.some(c=>c.erp_id===item.erp_id)} onClick={()=>change([...draft.components,{...item,required_quantity:1}])}>დამატება</AdminButton>
          </div>
        </div>)}
      </div>}
      <AdminTable label="ERP კომპონენტები">
        <thead><tr><th>პროდუქტი</th><th>შტრიხკოდი / არტიკული / დამატებითი ჯგუფი</th><th>რაოდენობა</th><th>მოქმედება</th></tr></thead>
        <tbody>{draft.components.map((c,i)=><tr key={c.erp_id}>
          <td>{c.name}<br/><small>{c.erp_id}</small></td><td>{c.barcode??"—"} / {c.internal_code??"—"} / {c.secondary_barcode??"—"}<br/><small>Master: {c.master_product_id??"—"}</small>{c.source_present===false&&<p className="text-red-700 text-xs">წყაროში აღარ არის</p>}</td>
          <td><AdminInput id={"component-qty-"+i} label="რაოდენობა" type="number" min={1} max={10000} step={1} value={c.required_quantity||""} disabled={busy} onChange={e=>change(draft.components.map(row=>row.erp_id===c.erp_id?{...row,required_quantity:Number(e.target.value)}:row))}/></td>
          <td><AdminButton variant="danger" disabled={busy} onClick={()=>change(draft.components.filter(row=>row.erp_id!==c.erp_id))}>წაშლა</AdminButton></td>
        </tr>)}</tbody>
      </AdminTable>
      <div className="space-y-2">
        <AdminButton disabled={busy||dirty} onClick={()=>void checkStock()}>შენახული მონახაზის მარაგის შემოწმება</AdminButton>
        {preview && <div className="border border-line p-3 space-y-2">
          <p className="text-sm">მარაგის თარიღი: {preview.captured_at ? new Date(preview.captured_at).toLocaleString("ka-GE") : "მონაცემები არ არის"}</p>
          <p className="font-semibold">სრული პროდუქტი: {preview.available ?? "უცნობია"}</p>
          {preview.captured_at && Date.now()-Date.parse(preview.captured_at)>24*60*60*1000 && <AdminAlert tone="warning">მარაგის მონაცემები 24 საათზე ძველია.</AdminAlert>}
          {preview.warehouses.map(w=><p key={w.warehouse_id} className="text-sm">{w.name}: {w.complete_units}</p>)}
          <p className="text-xs">სატესტო გაანგარიშება შენახული მონახაზის მიხედვით; არ გამოიყენება გაყიდვებისთვის.</p>
        </div>}
      </div>
      <div className="flex flex-wrap gap-2">
        <AdminButton variant="primary" disabled={busy||!dirty||draft.components.some(c=>!Number.isInteger(c.required_quantity)||c.required_quantity<1||c.required_quantity>10000)} onClick={()=>void save()}>მონახაზის შენახვა</AdminButton>
        <AdminButton disabled={busy} onClick={()=>{if(window.confirm("შეუნახავი ცვლილებები გაუქმდება. გაგრძელება?"))setReload(v=>v+1);}}>განახლება</AdminButton>
      </div>
    </>}
  </div>;
}
