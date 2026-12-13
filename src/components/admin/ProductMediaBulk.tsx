"use client";
import {useState} from "react";
import {BULK_MEDIA_LIMIT,type MediaPlan} from "@/lib/product-media-bulk";
type Row=MediaPlan & {matched:boolean};
type Outcome={status:"uploaded"|"reused"|"failed";message:string};
const endpoint="/api/admin/products/media-bulk";
const headers={"x-product-media":"1"};
export function ProductMediaBulk(){
  const [files,setFiles]=useState<File[]>([]);
  const [rows,setRows]=useState<Row[]>([]);
  const [results,setResults]=useState<Record<number,Outcome>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [allowUnmatched,setAllowUnmatched]=useState(false);
  async function preview(){
    setBusy(true);setError("");setRows([]);setResults({});setAllowUnmatched(false);
    try{
      const res=await fetch(endpoint,{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({files:files.map(f=>({name:f.name,size:f.size}))})});
      const data=await res.json();
      if(!res.ok||!Array.isArray(data.rows)||data.rows.length!==files.length)throw new Error(data.error||"შემოწმება ვერ მოხერხდა.");
      setRows(data.rows);
    }catch(e){setError(e instanceof Error?e.message:"შემოწმება ვერ მოხერხდა.");}
    finally{setBusy(false);}
  }
  const ready=rows.map((row,index)=>({row,index})).filter(({row,index})=>!row.problem&&(row.matched||allowUnmatched)&&!["uploaded","reused"].includes(results[index]?.status??""));
  async function upload(){
    setBusy(true);setError("");
    try{
      for(const {index} of ready){
        let outcome:Outcome;
        try{
          const form=new FormData();form.append("file",files[index]);
          const res=await fetch(endpoint,{method:"POST",headers,body:form});
          const data=await res.json();
          if(!res.ok||!["uploaded","reused"].includes(data.status))throw new Error(data.error||"ატვირთვა ვერ მოხერხდა.");
          outcome={status:data.status,message:data.auditWarning?"ფაილი შენახულია; აუდიტის ჩანაწერი ვერ შეიქმნა.":data.status==="reused"?"იგივე ფაილი უკვე არსებობს":"ატვირთულია"};
        }catch(e){outcome={status:"failed",message:e instanceof Error?e.message:"ატვირთვა ვერ მოხერხდა."};}
        setResults(previous=>({...previous,[index]:outcome}));
      }
    }finally{setBusy(false);}
  }
  return <section className="space-y-4">
    <p className="text-[13px]">აირჩიეთ მაქსიმუმ {BULK_MEDIA_LIMIT} WebP ფაილი (თითოეული მაქსიმუმ 4 MiB). მაგალითი: 20260523_01.webp. ატვირთვა არ ცვლის პროდუქტის გამოქვეყნებულ გალერეას.</p>
    <div className="flex flex-wrap items-center gap-3">
      <label className="text-[12px]">ფაილები <input type="file" multiple accept=".webp,image/webp" disabled={busy} onChange={e=>{
        const chosen=Array.from(e.target.files??[]);setRows([]);setResults({});setAllowUnmatched(false);
        if(chosen.length>BULK_MEDIA_LIMIT){setFiles([]);setError("მაქსიმუმ 100 ფაილი ერთ ჯერზე.");e.target.value="";return;}
        setFiles(chosen);setError("");
      }}/></label>
      <button type="button" className="ad-button ad-button-secondary" disabled={busy||!files.length} onClick={()=>void preview()}>შემოწმება ({files.length})</button>
    </div>
    {error&&<p role="alert" className="text-sale text-[12px]">{error}</p>}
    {rows.length>0&&<>
      <div className="flex flex-wrap gap-4 text-[12px]" aria-live="polite">
        <span>ნაპოვნი: {rows.filter(r=>r.matched&&!r.problem).length}</span>
        <span>პროდუქტი ჯერ არ არსებობს: {rows.filter(r=>!r.matched&&!r.problem).length}</span>
        <span>შეცდომა: {rows.filter(r=>r.problem).length}</span>
        <span>ატვირთული / არსებული: {Object.values(results).filter(r=>r.status!=="failed").length}</span>
      </div>
      <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" checked={allowUnmatched} disabled={busy} onChange={e=>setAllowUnmatched(e.target.checked)}/> პროდუქტის შექმნამდე ფოტოების ატვირთვაც</label>
      <div className="ad-table-frame overflow-x-auto"><table className="ad-table min-w-[620px]">
        <thead><tr><th scope="col">ფაილი</th><th scope="col">SKU</th><th scope="col">საცავის მისამართი</th><th scope="col">სტატუსი</th></tr></thead>
        <tbody>{rows.map((r,i)=><tr key={i}><td>{r.name}</td><td>{r.sku??"—"}</td><td>{r.path??"—"}</td><td>{results[i]?.message??r.problem??(r.matched?"პროდუქტი ნაპოვნია":"პროდუქტი ჯერ არ არსებობს")}</td></tr>)}</tbody>
      </table></div>
      <button type="button" className="ad-button ad-button-primary" disabled={busy||!ready.length} onClick={()=>void upload()}>საცავში ატვირთვა ({ready.length})</button>
    </>}
    {busy&&<p role="status" className="text-[12px]">მუშავდება…</p>}
  </section>;
}
