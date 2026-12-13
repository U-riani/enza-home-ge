"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {assignmentSelection,type LibraryResult,type LibraryStatus} from "@/lib/product-media-library";
import {storageImageUrl} from "@/lib/product-image-storage";
const labels:Record<LibraryStatus,string>={all:"ყველა",assigned:"მიბმული",ready:"მზადაა მისაბმელად",unmatched:"პროდუქტი არ არსებობს",invalid:"არასწორი ფაილი"};
const endpoint="/api/admin/products/media-library";
export function ProductMediaLibrary({origin}:{origin:string|undefined}){
  const [draft,setDraft]=useState("");
  const [query,setQuery]=useState("");
  const [status,setStatus]=useState<LibraryStatus>("all");
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState(0);
  const [data,setData]=useState<LibraryResult|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [confirm,setConfirm]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    setBusy(true);setData(null);setSelected([]);setConfirm(false);setError("");
    const params=new URLSearchParams({q:query,status,page:String(page)});
    void (async()=>{
      try{
        const res=await fetch(endpoint+"?"+params,{signal:controller.signal,cache:"no-store"});
        const body=await res.json();
        if(!res.ok)throw new Error(body.error??"მედია ბიბლიოთეკა ვერ ჩაიტვირთა.");
        if(!controller.signal.aborted)setData(body);
      }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"მედია ბიბლიოთეკა ვერ ჩაიტვირთა.");}
      finally{if(!controller.signal.aborted)setBusy(false);}
    })();
    return ()=>controller.abort();
  },[query,status,page,revision]);
  const rows=data?.rows??[];
  const items=assignmentSelection(rows,selected);
  const ready=rows.filter(r=>r.status==="ready");
  const pages=Math.max(1,Math.ceil((data?.total??0)/48));
  const changeFilter=(s:LibraryStatus)=>{setStatus(s);setPage(1);setNotice("");};
  async function attach(){
    if(!confirm||!items.length||saving)return;
    setSaving(true);setError("");setNotice("");
    try{
      const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","x-product-media":"1"},body:JSON.stringify({items})});
      const body=await res.json();
      if(!res.ok)throw new Error(body.error??"მიბმა ვერ შესრულდა.");
      setNotice("მიბმულია "+body.attached+" ფოტო.");
      setSelected([]);setConfirm(false);setPage(1);setRevision(n=>n+1);
    }catch(e){setError(e instanceof Error?e.message:"მიბმა ვერ შესრულდა.");setConfirm(false);}
    finally{setSaving(false);}
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap gap-2" aria-label="ფოტოების სტატუსი">
      {(Object.keys(labels) as LibraryStatus[]).map(s=><button type="button" key={s} disabled={saving} aria-pressed={status===s} className={"ad-button "+(status===s?"ad-button-primary":"ad-button-secondary")} onClick={()=>changeFilter(s)}>{labels[s]} {data?.counts[s]??"—"}</button>)}
    </div>
    <form className="flex flex-wrap items-center gap-2" onSubmit={e=>{e.preventDefault();setQuery(draft.trim());setPage(1);setNotice("");}}>
      <label className="text-[12px]">SKU / დასახელება <input className="ad-input" value={draft} maxLength={120} disabled={saving} onChange={e=>setDraft(e.target.value)}/></label>
      <button type="submit" className="ad-button ad-button-secondary" disabled={saving}>ძებნა</button>
      <button type="button" className="ad-button ad-button-secondary" disabled={saving||busy} onClick={()=>{setNotice("");setRevision(n=>n+1);}}>განახლება</button>
    </form>
    {error&&<p role="alert" className="ad-alert ad-alert-danger">{error}</p>}
    {notice&&<p role="status" className="ad-alert ad-alert-success">{notice}</p>}
    {busy&&<p role="status" className="ad-hint">იტვირთება…</p>}
    {data&&<>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" disabled={saving||!ready.length} checked={ready.length>0&&ready.every(r=>selected.includes(r.path))} onChange={e=>{setConfirm(false);setSelected(e.target.checked?ready.map(r=>r.path):[]);}}/> ამ გვერდის მისაბმელი ფოტოები</label>
        <button type="button" className="ad-button ad-button-primary" disabled={saving||!items.length} onClick={()=>setConfirm(true)}>მიბმა ({items.length})</button>
        <span className="ad-hint">სულ: {data.total}</span>
      </div>
      {confirm&&<div className="ad-alert ad-alert-info space-y-2">
        <p>დაემატება {items.length} ფოტო შესაბამის პროდუქტებს. არსებული ფოტოები შენარჩუნდება; პროდუქტის ხილვადობა არ შეიცვლება.</p>
        <ul className="max-h-40 overflow-y-auto text-[12px]">{items.map(i=><li key={i.path}>{i.path}</li>)}</ul>
        <div className="flex gap-2"><button type="button" className="ad-button ad-button-primary" disabled={saving} onClick={()=>void attach()}>დადასტურება</button><button type="button" className="ad-button ad-button-secondary" disabled={saving} onClick={()=>setConfirm(false)}>გაუქმება</button></div>
      </div>}
      {!rows.length?<p className="ad-hint">ფოტოები ვერ მოიძებნა.</p>:<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {rows.map(r=>{
          const url=storageImageUrl(origin,r.path);
          return <article key={r.path} className="min-w-0 border border-line bg-white p-2 space-y-2">
            {url?<a href={url} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- direct Storage preview */}
              <img src={url} alt={r.path} loading="lazy" className="aspect-square w-full bg-surface object-contain"/>
            </a>:<div className="aspect-square bg-surface flex items-center justify-center text-[12px]">პრევიუ მიუწვდომელია</div>}
            <p className="break-all text-[11px]">{r.path}</p>
            <p className="text-[12px] font-medium">{labels[r.status]}</p>
            {r.product_name&&<p className="break-words text-[11px]">{r.product_name}</p>}
            {r.bytes!==null&&<p className="ad-hint">{Math.round(r.bytes/1024)} KB</p>}
            {r.status==="ready"&&<label className="flex items-center gap-2 text-[12px]"><input type="checkbox" disabled={saving} checked={selected.includes(r.path)} onChange={e=>{setConfirm(false);setSelected(old=>e.target.checked?[...old,r.path]:old.filter(p=>p!==r.path));}}/> არჩევა</label>}
            {r.product_id&&r.status==="ready"&&<Link className="ad-back" href={"/admin/products/"+encodeURIComponent(r.sku)}>პროდუქტი</Link>}
          </article>;
        })}
      </div>}
      <div className="flex items-center gap-3">
        <button type="button" className="ad-button ad-button-secondary" disabled={saving||page<=1} onClick={()=>setPage(p=>p-1)}>წინა</button>
        <span className="ad-hint">{page} / {pages}</span>
        <button type="button" className="ad-button ad-button-secondary" disabled={saving||page>=pages} onClick={()=>setPage(p=>p+1)}>შემდეგი</button>
      </div>
    </>}
  </section>;
}
