"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {storageImageUrl} from "@/lib/product-image-storage";
import {galleryDraft,moveGalleryPath,removeGalleryPath,restoreGalleryPath,type GallerySnapshot,type GalleryDraft} from "@/lib/product-gallery";
const endpoint="/api/admin/products/gallery";
export function ProductStorageGallery({productId,origin,effectiveGallery}:{productId:string;origin:string|undefined;effectiveGallery:string[]}){
  const router=useRouter();
  const [snapshot,setSnapshot]=useState<GallerySnapshot|null>(null);
  const [draft,setDraft]=useState<GalleryDraft|null>(null);
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [promote,setPromote]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError("");setSnapshot(null);setDraft(null);setPromote(false);
    void(async()=>{
      try{
        const res=await fetch(endpoint+"?productId="+encodeURIComponent(productId),{cache:"no-store",signal:controller.signal});
        const data=await res.json();
        if(!res.ok)throw new Error(data.error??"გალერეა ვერ ჩაიტვირთა.");
        if(!controller.signal.aborted){setSnapshot(data);setDraft(galleryDraft(data));}
      }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"გალერეა ვერ ჩაიტვირთა.");}
      finally{if(!controller.signal.aborted)setLoading(false);}
    })();
    return()=>controller.abort();
  },[productId,revision]);
  const dirty=!!snapshot&&!!draft&&(promote||JSON.stringify(draft)!==JSON.stringify(galleryDraft(snapshot)));
  const items=new Map(snapshot?.items.map(i=>[i.path,i])??[]);
  const missing=draft?.ordered.some(p=>!items.get(p)?.object_id)??false;
  function stage(next:GalleryDraft){setDraft(next);setNotice("");setError("");}
  async function save(){
    if(!snapshot||!draft||!dirty||saving||missing)return;
    setSaving(true);setError("");setNotice("");
    try{
      const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","x-product-media":"1"},
        body:JSON.stringify({productId,expected:snapshot,...draft})});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error??"შენახვა ვერ მოხერხდა.");
      setSnapshot(data);setDraft(galleryDraft(data));setPromote(false);setNotice("გალერეის ცვლილებები შენახულია.");router.refresh();
    }catch(e){setError(e instanceof Error?e.message:"შენახვა ვერ მოხერხდა.");}
    finally{setSaving(false);}
  }
  return <section className="ad-editor-section space-y-3">
    <div className="flex flex-wrap justify-between items-center gap-2">
      <h3 className="text-[13px] font-semibold">Supabase Storage — გალერეის მართვა</h3>
      <div className="flex gap-2"><Link href="/admin/products/media-bulk" className="ad-button ad-button-secondary">ატვირთვა</Link><Link href="/admin/products/media-library" className="ad-button ad-button-secondary">მედია ბიბლიოთეკა</Link></div>
    </div>
    <p className="ad-hint">შენახვის შემდეგ შერჩეული Storage ფოტოები გამოჩნდება მითითებული რიგით, გარე ფოტოებამდე. ფაილები არ იშლება. ძველი ფოტოს დამალვა შექცევადია; ახალი ფოტოს მოხსნა აბრუნებს მას ბიბლიოთეკაში.</p>
    {effectiveGallery[0]&&<div className="flex items-center gap-3 text-[12px]">
      {/* eslint-disable-next-line @next/next/no-img-element -- direct preview */}
      <img src={effectiveGallery[0]} alt="მიმდინარე მთავარი ფოტო" className="h-16 w-16 bg-surface object-contain"/> მიმდინარე მთავარი ფოტო · {effectiveGallery.length} ფოტო
    </div>}
    {loading&&<p role="status" className="ad-hint">იტვირთება…</p>}
    {error&&<p role="alert" className="ad-alert ad-alert-danger">{error}</p>}
    {notice&&<p role="status" className="ad-alert ad-alert-success">{notice}</p>}
    {snapshot&&draft&&<>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {draft.ordered.map((path,index)=>{
          const item=items.get(path)!;const url=storageImageUrl(origin,path);
          return <article key={path} className="min-w-0 border border-line p-2 space-y-2">
            {url&&item.object_id?(
              /* eslint-disable-next-line @next/next/no-img-element -- direct Storage preview */
              <img src={url} alt={path} loading="lazy" className="aspect-square w-full bg-surface object-contain"/>
            ):<p className="aspect-square bg-surface text-[12px]">ფაილი ვერ მოიძებნა</p>}
            <p className="text-[12px] font-medium">{index===0?(dirty?"ახალი მთავარი ფოტო":"პირველი Storage ფოტო"):String(index+1)}</p>
            <p className="break-all ad-hint">{path}</p>
            <div className="flex flex-wrap gap-1">
              <button type="button" aria-label={"წინ გადატანა "+path} className="ad-button ad-button-secondary" disabled={saving||index===0} onClick={()=>stage({...draft,ordered:moveGalleryPath(draft.ordered,index,index-1)})}>←</button>
              <button type="button" aria-label={"უკან გადატანა "+path} className="ad-button ad-button-secondary" disabled={saving||index===draft.ordered.length-1} onClick={()=>stage({...draft,ordered:moveGalleryPath(draft.ordered,index,index+1)})}>→</button>
              <button type="button" className="ad-button ad-button-secondary" disabled={saving||!item.object_id} onClick={()=>{setPromote(true);stage({...draft,ordered:moveGalleryPath(draft.ordered,index,0)});}}>მთავარი</button>
            </div>
            <button type="button" className="text-[12px] underline text-sale" disabled={saving} onClick={()=>stage(removeGalleryPath(draft,item))}>{item.kind==="migrated"?"დამალვა":"გალერეიდან მოხსნა"}</button>
          </article>;
        })}
      </div>
      {!draft.ordered.length&&<p className="ad-hint">Storage გალერეაში ფოტო არ არის.</p>}
      {[...draft.hidden,...draft.detach].length>0&&<div className="border border-line p-3 space-y-2">
        <p className="text-[12px] font-medium">დამალული / მოსახსნელი ფოტოები</p>
        {[...draft.hidden,...draft.detach].map(path=><div key={path} className="flex flex-wrap items-center justify-between gap-2 text-[12px]"><span className="break-all">{path} — {draft.hidden.includes(path)?"დამალული":"მიბმა მოიხსნება"}</span><button type="button" className="ad-button ad-button-secondary" disabled={saving||!items.get(path)?.object_id} onClick={()=>stage(restoreGalleryPath(draft,path))}>აღდგენა</button></div>)}
      </div>}
      {missing&&<p role="alert" className="ad-alert ad-alert-warning">შენახვამდე დამალეთ ან მოხსენით დაკარგული ფაილები.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="ad-button ad-button-primary" disabled={saving||!dirty||missing} onClick={()=>void save()}>შენახვა</button>
        <button type="button" className="ad-button ad-button-secondary" disabled={saving||!dirty} onClick={()=>{setPromote(false);stage(galleryDraft(snapshot));}}>ცვლილებების გაუქმება</button>
        <button type="button" className="ad-button ad-button-secondary" disabled={saving||dirty} onClick={()=>{setNotice("");setRevision(n=>n+1);}}>განახლება</button>
      </div>
    </>}
    {!snapshot&&!loading&&<button type="button" className="ad-button ad-button-secondary" onClick={()=>setRevision(n=>n+1)}>ხელახლა ჩატვირთვა</button>}
  </section>;
}
