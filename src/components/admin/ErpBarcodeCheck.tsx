"use client";
import {useState} from "react";
import {AdminInput,AdminButton,AdminAlert} from "./ui/primitives";
import type {ErpBrowseResult} from "@/modules/catalogue/erp-browser";
export function ErpBarcodeCheck(){
 const [code,setCode]=useState(""),[busy,setBusy]=useState(false),[result,setResult]=useState<ErpBrowseResult|null>(null),[error,setError]=useState("");
 async function check(){
  setBusy(true);setResult(null);setError("");
  try{
   const res=await fetch("/api/admin/products/erp-components?"+new URLSearchParams({query:code.trim(),field:"barcode",status:"all",page:"1"}),{cache:"no-store"});
   const data=await res.json();
   if(!res.ok)throw Error(data.error??"ERP მონაცემები ვერ მოიძებნა.");
   setResult(data as ErpBrowseResult);
  }catch(e){setError(e instanceof Error?e.message:"შემოწმება ვერ შესრულდა.");}finally{setBusy(false);}
 }
 const present=result?.items.filter(x=>x.source_present===true&&x.barcode===code.trim())??[];
 const verified=!!result&&result.total===result.items.length&&present.length===1;
 return <details className="ad-card"><summary className="cursor-pointer font-medium">ERP შტრიხკოდის შემოწმება</summary><form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();if(!busy&&code.trim())void check();}}><AdminInput id="check-erp-barcode" label="ERP შტრიხკოდი" value={code} disabled={busy} maxLength={200} onChange={e=>{setCode(e.target.value);setResult(null);setError("");}}/><AdminButton type="submit" disabled={busy||!code.trim()}>შემოწმება</AdminButton></form>
 {error&&<AdminAlert tone="danger">{error}</AdminAlert>}
 {result&&<div className="mt-3 space-y-2"><AdminAlert tone={verified?"success":"warning"}>{verified?"ERP კომპონენტი დადასტურებულია.":result.total===0?"ეს შტრიხკოდი სინქრონიზებულ ERP კატალოგში ვერ მოიძებნა.":present.length===0?"კომპონენტის მიმდინარე წყარო დადასტურებული არ არის.":"შტრიხკოდი არ არის ერთმნიშვნელოვანი — გადაამოწმეთ ERP."}</AdminAlert>{result.items.map(x=><div key={x.erp_id} className="text-sm">{x.name} · {x.barcode??"—"} · {x.source_present===true?"აქტუალური":"დაუდასტურებელი"}</div>)}</div>}</details>;
}
