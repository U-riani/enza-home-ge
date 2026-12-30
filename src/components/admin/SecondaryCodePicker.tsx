"use client";
import {useState,useRef,useEffect} from "react";
import {AdminInput,AdminButton,AdminAlert} from "./ui/primitives";
import type {DraftComponent} from "@/modules/catalogue/components";
export function SecondaryCodePicker({code,onCode,onLoad,disabled,id="secondary-code"}:{code:string;onCode:(code:string)=>void;onLoad:(items:DraftComponent[])=>boolean;disabled:boolean;id?:string}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[count,setCount]=useState<number|null>(null);
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 async function load(){
  const c=new AbortController();request.current?.abort();request.current=c;
  setBusy(true);setError("");setCount(null);
  try{
   const res=await fetch("/api/admin/products/erp-secondary?"+new URLSearchParams({code}),{cache:"no-store",signal:c.signal});
   const data=await res.json();
   if(c.signal.aborted)return;
   if(!res.ok||!Array.isArray(data.items)||!data.items.length)throw Error(data.error??"ERP კომპონენტები ვერ მოიძებნა.");
   if(onLoad(data.items))setCount(data.items.length);
  }catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:"ERP დამატებითი კოდი ვერ შემოწმდა.");}finally{if(!c.signal.aborted)setBusy(false);}
 }
 return <div className="space-y-2">
  <div className="flex flex-wrap items-end gap-2"><AdminInput id={id} label="ERP დამატებითი კოდი (Secondary Code)" value={code} maxLength={200} disabled={disabled||busy} onChange={e=>{onCode(e.target.value);setCount(null);setError("");}}/><AdminButton icon="search" disabled={disabled||busy||!code.trim()} onClick={()=>void load()}>{busy?"იტვირთება…":"კომპონენტების მოძებნა"}</AdminButton></div>
  <p className="ad-hint">ზუსტი ERP ჯგუფი. მოძიება შემოგთავაზებთ კომპონენტებს რაოდენობით 1; შეამოწმეთ და შეცვალეთ საჭიროების მიხედვით.</p>
  {error&&<AdminAlert tone="danger">{error}</AdminAlert>}
  {count!==null&&<p className="ad-hint">ნაპოვნია {count} კომპონენტი. გადაამოწმეთ სია.</p>}
 </div>;
}
