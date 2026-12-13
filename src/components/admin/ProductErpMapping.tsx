"use client";
import { useEffect, useState } from "react";
import { AdminAlert, AdminButton, AdminInput, AdminTable } from "@/components/admin/ui/primitives";
import type { ComponentDraft, DraftComponent, ErpItem } from "@/modules/catalogue/components";

const endpoint = "/api/admin/products/erp-mapping";
async function request(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "მოთხოვნა ვერ შესრულდა.");
  return data;
}
export function ProductErpMapping({ sku }: { sku: string }) {
  const [draft, setDraft] = useState<ComponentDraft | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ErpItem[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setDraft(null); setError(""); setNotice(""); setResults([]); setSearched(false); setQuery("");
    request(endpoint + "?sku=" + encodeURIComponent(sku), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setDraft(data.draft); })
      .catch(err => { if (!controller.signal.aborted) setError(String(err.message ?? err)); });
    return () => controller.abort();
  }, [sku, reload]);
  function change(components: DraftComponent[]) {
    setDraft(d => d ? { ...d, components } : d); setNotice("");
  }
  async function search() {
    setBusy(true); setError(""); setResults([]); setSearched(false);
    try {
      const data = await request(endpoint + "?query=" + encodeURIComponent(query.trim()));
      setResults(data.items); setSearched(true);
    } catch (err) { setError(err instanceof Error ? err.message : "ძიება ვერ შესრულდა."); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!draft) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await request(endpoint, {method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({sku,revision:draft.revision,components:draft.components.map(({erp_id,required_quantity})=>({erp_id,required_quantity}))})});
      setDraft(data.draft); setNotice("მონახაზი შენახულია.");
    } catch (err) { setError(err instanceof Error ? err.message : "ვერ შეინახა."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4">
    <AdminAlert tone="warning">მონახაზი — ERP ბმულები ჯერ არ მოქმედებს მარაგზე, ფასზე ან შეკვეთებზე.</AdminAlert>
    {error && <AdminAlert tone="danger">{error}</AdminAlert>}
    {notice && <AdminAlert tone="success">{notice}</AdminAlert>}
    {!draft ? <AdminButton disabled={busy} onClick={()=>setReload(v=>v+1)}>თავიდან ჩატვირთვა</AdminButton> : <>
      <p className="text-sm">SKU: {sku} · {draft.components.length === 0 ? "ბმული არ არის" : draft.components.length === 1 && draft.components[0].required_quantity === 1 ? "მარტივი პროდუქტი" : "კომპოზიტური პროდუქტი"}</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault(); if(query.trim()&&!busy) void search();}}>
        <AdminInput id="erp-query" label="ERP ძიება" placeholder="შტრიხკოდი, არტიკული ან შიდა კოდი" value={query} onChange={e=>setQuery(e.target.value)} maxLength={200} disabled={busy}/>
        <AdminButton type="submit" icon="search" disabled={busy||!query.trim()}>ძიება</AdminButton>
      </form>
      {searched && results.length===0 && <p className="text-sm">ზუსტი დამთხვევა ვერ მოიძებნა.</p>}
      {results.length>0 && <div className="space-y-2">
        {results.length===100 && <AdminAlert tone="warning">ნაჩვენებია პირველი 100 დამთხვევა. დააზუსტეთ კოდი.</AdminAlert>}
        {results.map(item=><div key={item.erp_id} className="flex flex-wrap items-center justify-between gap-2 border border-line p-2">
          <div><strong>{item.name}</strong><p className="text-xs">ID: {item.erp_id} · შტრიხკოდი: {item.barcode??"—"} · არტიკული: {item.article_code??"—"} · შიდა კოდი: {item.inner_code??"—"}</p></div>
          <AdminButton icon="plus" disabled={busy||draft.components.length>=100||draft.components.some(c=>c.erp_id===item.erp_id)} onClick={()=>change([...draft.components,{...item,required_quantity:1}])}>დამატება</AdminButton>
        </div>)}
      </div>}
      <AdminTable label="ERP კომპონენტები">
        <thead><tr><th>პროდუქტი</th><th>შტრიხკოდი / არტიკული / შიდა კოდი</th><th>რაოდენობა</th><th>მოქმედება</th></tr></thead>
        <tbody>{draft.components.map((c,i)=><tr key={c.erp_id}>
          <td>{c.name}<br/><small>{c.erp_id}</small></td><td>{c.barcode??"—"} / {c.article_code??"—"} / {c.inner_code??"—"}</td>
          <td><AdminInput id={"component-qty-"+i} label="რაოდენობა" type="number" min={1} max={10000} step={1} value={c.required_quantity||""} disabled={busy} onChange={e=>change(draft.components.map(row=>row.erp_id===c.erp_id?{...row,required_quantity:Number(e.target.value)}:row))}/></td>
          <td><AdminButton variant="danger" disabled={busy} onClick={()=>change(draft.components.filter(row=>row.erp_id!==c.erp_id))}>წაშლა</AdminButton></td>
        </tr>)}</tbody>
      </AdminTable>
      <div className="flex flex-wrap gap-2">
        <AdminButton variant="primary" disabled={busy||draft.components.some(c=>!Number.isInteger(c.required_quantity)||c.required_quantity<1||c.required_quantity>10000)} onClick={()=>void save()}>მონახაზის შენახვა</AdminButton>
        <AdminButton disabled={busy} onClick={()=>{if(window.confirm("შეუნახავი ცვლილებები გაუქმდება. გაგრძელება?"))setReload(v=>v+1);}}>განახლება</AdminButton>
      </div>
    </>}
  </div>;
}
