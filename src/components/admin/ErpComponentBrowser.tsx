"use client";
import {useEffect,useState} from "react";
import {AdminAlert,AdminButton,AdminInput,AdminSelect,AdminStatus,AdminTable} from "@/components/admin/ui/primitives";
import {canAddErpItem,type ErpBrowseField,type ErpSourceStatus,type ErpBrowseResult,type ErpPhysicalStock} from "@/modules/catalogue/erp-browser";
import type {ErpItem} from "@/modules/catalogue/components";
const endpoint="/api/admin/products/erp-components";
const fields:Record<ErpBrowseField,string>={all:"ყველა ველი",name:"დასახელება",erp_id:"ERP ID",barcode:"შტრიხკოდი",internal_code:"არტიკული",secondary_barcode:"დამატებითი კოდი",master_product_id:"Master ID"};
const statuses:Record<ErpSourceStatus,string>={present:"წყაროში არის",absent:"წყაროში აღარ არის",unverified:"დაუდასტურებელი",all:"ყველა"};
async function read<T>(params:URLSearchParams,signal:AbortSignal):Promise<T>{
  const res=await fetch(endpoint+"?"+params.toString(),{signal,cache:"no-store"});
  const data=await res.json();
  if(!res.ok)throw Error(data.error??"მონაცემები ვერ ჩაიტვირთა.");
  return data as T;
}
function SourceState({value}:{value:boolean|null}){
  return <AdminStatus tone={value===true?"success":value===false?"warning":"neutral"}>{value===true?"წყაროში არის":value===false?"წყაროში აღარ არის":"დაუდასტურებელი"}</AdminStatus>;
}
function Capture({stamp}:{stamp:string|null}){
  if(!stamp)return <AdminAlert tone="warning">სინქრონიზებული მარაგი ჯერ არ არის.</AdminAlert>;
  return <><p className="text-xs">ERP მონაცემების თარიღი: {new Date(stamp).toLocaleString("ka-GE")}</p>{Date.now()-Date.parse(stamp)>86400000&&<AdminAlert tone="warning">ERP მონაცემები 24 საათზე ძველია. მხოლოდ ისტორიული გადახედვა.</AdminAlert>}</>;
}
export function ErpComponentBrowser({selected,onAdd,disabled}:{selected:string[];onAdd:(item:ErpItem)=>void;disabled:boolean}){
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState("");
  const [field,setField]=useState<ErpBrowseField>("all");
  const [status,setStatus]=useState<ErpSourceStatus>("present");
  const [filter,setFilter]=useState({query:"",field:"all" as ErpBrowseField,status:"present" as ErpSourceStatus,page:1});
  const [result,setResult]=useState<ErpBrowseResult|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const [stockId,setStockId]=useState<string|null>(null);
  const [stock,setStock]=useState<ErpPhysicalStock|null>(null);
  const [stockError,setStockError]=useState("");
  useEffect(()=>{
    if(!open)return;
    const c=new AbortController();setLoading(true);setError("");setResult(null);setStockId(null);setStock(null);
    read<ErpBrowseResult>(new URLSearchParams({...filter,page:String(filter.page)}),c.signal)
      .then(r=>{if(!c.signal.aborted)setResult(r);})
      .catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:"ძიება ვერ შესრულდა.");})
      .finally(()=>{if(!c.signal.aborted)setLoading(false);});
    return ()=>c.abort();
  },[open,filter]);
  useEffect(()=>{
    if(!open||!stockId)return;
    const c=new AbortController();setStock(null);setStockError("");
    read<ErpPhysicalStock>(new URLSearchParams({erp_id:stockId}),c.signal)
      .then(r=>{if(!c.signal.aborted)setStock(r);})
      .catch(e=>{if(!c.signal.aborted)setStockError(e instanceof Error?e.message:"მარაგი ვერ ჩაიტვირთა.");});
    return ()=>c.abort();
  },[open,stockId,filter]);
  function group(code:string,f:ErpBrowseField){
    setQuery(code);setField(f);setStatus("all");setFilter({query:code,field:f,status:"all",page:1});
  }
  return <section className="border border-line p-3 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">ERP კომპონენტების კატალოგი</h3><AdminButton aria-expanded={open} icon={open?"down":"search"} onClick={()=>{setOpen(v=>!v);setStockId(null);}}> {open?"კატალოგის დახურვა":"კატალოგის გახსნა"}</AdminButton></div>
    {open&&<>
      <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();setFilter({query:query.trim(),field,status,page:1});}}>
        <AdminInput id="erp-browser-query" label="ძიება" placeholder="დასახელება ან ზუსტი კოდი" value={query} maxLength={200} onChange={e=>setQuery(e.target.value)}/>
        <AdminSelect id="erp-browser-field" label="ველი" value={field} onChange={e=>setField(e.target.value as ErpBrowseField)}>{Object.entries(fields).map(([k,v])=><option key={k} value={k}>{v}</option>)}</AdminSelect>
        <AdminSelect id="erp-browser-status" label="წყაროს სტატუსი" value={status} onChange={e=>setStatus(e.target.value as ErpSourceStatus)}>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</AdminSelect>
        <AdminButton type="submit" icon="search" disabled={loading}>ძიება</AdminButton>
        <AdminButton icon="refresh" disabled={loading} onClick={()=>setFilter(f=>({...f}))}>განახლება</AdminButton>
      </form>
      {loading&&<p role="status" className="text-sm">იტვირთება...</p>}
      {error&&<AdminAlert tone="danger">{error}</AdminAlert>}
      {result&&<>
        <Capture stamp={result.captured_at}/>
        <p className="text-sm">ნაპოვნია: {result.total} · წყაროს კომპონენტები: {result.source_item_count??"უცნობია"}</p>
        {result.items.length===0?<p className="text-sm">კომპონენტები ვერ მოიძებნა.</p>:<AdminTable label="ERP კატალოგი"><thead><tr><th>კომპონენტი / ERP ID</th><th>იდენტიფიკატორები</th><th>სტატუსი</th><th>მოქმედება</th></tr></thead><tbody>
          {result.items.map(item=><tr key={item.erp_id}><td>{item.name}<br/><small>{item.erp_id}</small></td><td><small>შტრიხკოდი: {item.barcode??"—"}<br/>არტიკული: {item.internal_code??"—"}<br/>დამატებითი: {item.secondary_barcode??"—"}<br/>Master: {item.master_product_id??"—"}</small></td><td><SourceState value={item.source_present}/></td><td><div className="flex flex-wrap gap-2">
            <AdminButton disabled={disabled||!canAddErpItem(item,selected)} icon="plus" onClick={()=>onAdd(item)}>{selected.includes(item.erp_id)?"დამატებულია":"დამატება"}</AdminButton>
            <AdminButton aria-expanded={stockId===item.erp_id} onClick={()=>{setStock(null);setStockError("");setStockId(v=>v===item.erp_id?null:item.erp_id);}}>მარაგი</AdminButton>
            {item.internal_code&&<AdminButton onClick={()=>group(item.internal_code!,"internal_code")}>არტიკულის ჯგუფი</AdminButton>}
            {item.secondary_barcode&&<AdminButton onClick={()=>group(item.secondary_barcode!,"secondary_barcode")}>დამატებითი ჯგუფი</AdminButton>}
            {item.master_product_id&&<AdminButton onClick={()=>group(item.master_product_id!,"master_product_id")}>Master ჯგუფი</AdminButton>}
          </div></td></tr>)}
        </tbody></AdminTable>}
        <div className="flex items-center gap-2"><AdminButton icon="left" disabled={result.page<=1} onClick={()=>setFilter(f=>({...f,page:f.page-1}))}>წინა</AdminButton><span className="text-sm">{result.page} / {Math.max(1,Math.ceil(result.total/result.page_size))}</span><AdminButton icon="right" disabled={result.page*result.page_size>=result.total} onClick={()=>setFilter(f=>({...f,page:f.page+1}))}>შემდეგი</AdminButton></div>
      </>}
      {stockId&&<div className="border border-line p-3 space-y-2"><div className="flex justify-between items-center gap-2"><strong className="text-sm">ფიზიკური მარაგი · {stockId}</strong><AdminButton icon="close" onClick={()=>setStockId(null)}>დახურვა</AdminButton></div>
        {stockError?<AdminAlert tone="danger">{stockError}</AdminAlert>:!stock?<p role="status" className="text-sm">იტვირთება...</p>:<>
          <Capture stamp={stock.captured_at}/>
          {stock.source_present!==true?<AdminAlert tone="warning">კომპონენტის მიმდინარე წყარო დადასტურებული არ არის.</AdminAlert>:stock.warehouses.length===0?<p className="text-sm">მარაგის ჩანაწერები არ არის.</p>:<AdminTable label="ფიზიკური მარაგი საწყობების მიხედვით"><thead><tr><th>საწყობი</th><th>გაყიდვისთვის დაშვებული (სატესტო)</th><th>რაოდენობა</th></tr></thead><tbody>{stock.warehouses.map(w=><tr key={w.warehouse_id}><td>{w.name}<br/><small>{w.warehouse_id}</small></td><td>{w.sellable?"დიახ":"არა"}</td><td>{w.quantity}</td></tr>)}</tbody></AdminTable>}
          <p className="text-xs">ფიზიკური ნაშთი რეზერვების გამოკლების გარეშე. მხოლოდ არსებული ჩანაწერები; არ არის გასაყიდი სრული პროდუქტის რაოდენობა.</p>
        </>}
      </div>}
    </>}
  </section>;
}
