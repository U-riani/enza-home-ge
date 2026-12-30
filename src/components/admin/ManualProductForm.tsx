"use client";
import {useState,useRef} from "react";
import {AdminButton,AdminInput,AdminSelect,AdminTextarea,AdminAlert,AdminTable} from "./ui/primitives";
import {SecondaryCodePicker} from "./SecondaryCodePicker";
import {ErpComponentBrowser} from "./ErpComponentBrowser";
import {manualMasterParse,type ManualVariant,type ManualFamily} from "@/lib/import/manual-product";
import type {MasterSheetParse} from "@/lib/import/productMaster";
export type ManualSeed={name?:string;nameEn?:string;description?:string;category?:string;variantGroup?:string};
const empty=(id:number):ManualVariant=>({id,barcode:"",size:"",colour:"",artic:"",groupingCode:"",secondaryCode:"",parts:[]});
export function ManualProductForm({categories,seed,disabled,onPreview}:{categories:{slug:string;label:string}[];seed?:ManualSeed;disabled:boolean;onPreview:(parse:MasterSheetParse)=>void}){
  const [family,setFamily]=useState<ManualFamily>({name:seed?.name??"",nameEn:seed?.nameEn??"",description:seed?.description??"",category:seed?.category??"",variantGroup:seed?.variantGroup??"",variants:[empty(1)]});
  const next=useRef(2);
  const [selected,setSelected]=useState(1),[error,setError]=useState("");
  const active=family.variants.find(v=>v.id===selected)??family.variants[0];
  function edit(p:Partial<ManualFamily>){setFamily(f=>({...f,...p}));setError("");}
  function variant(p:Partial<ManualVariant>){setFamily(f=>({...f,variants:f.variants.map(v=>v.id===active.id?{...v,...p}:v)}));setError("");}
  function preview(){try{setError("");onPreview(manualMasterParse(family));}catch(e){setError(e instanceof Error?e.message:"შეამოწმეთ მონაცემები.");}}
  return <div className="grid gap-4">
    <section className="ad-card grid gap-3">
      <h2 className="ad-card-title">1. პროდუქტის ინფორმაცია</h2>
      <div className="grid gap-3 md:grid-cols-2">
        <AdminInput id="manual-name" label="დასახელება *" maxLength={300} value={family.name} disabled={disabled} onChange={e=>edit({name:e.target.value})}/>
        <AdminInput id="manual-name-en" label="დასახელება EN" maxLength={200} value={family.nameEn} disabled={disabled} onChange={e=>edit({nameEn:e.target.value})}/>
        <AdminSelect id="manual-category" label="კატეგორია *" value={family.category} disabled={disabled} onChange={e=>edit({category:e.target.value})}><option value="">აირჩიეთ</option>{categories.map(c=><option key={c.slug} value={c.slug}>{c.label}</option>)}</AdminSelect>
      </div>
      <AdminTextarea id="manual-description" label="აღწერა" rows={3} maxLength={4000} value={family.description} disabled={disabled} onChange={e=>edit({description:e.target.value})}/>
      <details><summary className="cursor-pointer text-sm">დამატებითი პარამეტრები</summary><AdminInput id="manual-family" label="ვარიანტის ჯგუფი" hint="ახალი პროდუქტისთვის დატოვეთ ცარიელი; ჯგუფი შეიქმნება პირველი შტრიხკოდიდან. არსებული ოჯახის ვარიანტის დამატებისას გამოიყენეთ მისი ჯგუფი." value={family.variantGroup} maxLength={80} disabled={disabled} onChange={e=>edit({variantGroup:e.target.value})}/></details>
    </section>
    <section className="ad-card grid gap-3">
      <div className="flex flex-wrap justify-between items-center gap-2"><h2 className="ad-card-title">2. გასაყიდი ვარიანტები ({family.variants.length})</h2><AdminButton icon="plus" disabled={disabled||family.variants.length>=40} onClick={()=>{const id=next.current++;edit({variants:[...family.variants,empty(id)]});setSelected(id);}}>ვარიანტის დამატება</AdminButton></div>
      <div className="flex flex-wrap gap-2">{family.variants.map((v,i)=><AdminButton key={v.id} disabled={disabled} variant={active.id===v.id?"primary":"secondary"} onClick={()=>setSelected(v.id)}>{i+1}. {v.size||v.colour||v.barcode||"ახალი ვარიანტი"} {v.parts.length>0?" · "+v.parts.length+" ERP":""}</AdminButton>)}</div>
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminInput id="manual-barcode" label="კომერციული შტრიხკოდი *" maxLength={60} value={active.barcode} disabled={disabled} onChange={e=>variant({barcode:e.target.value})}/>
        <AdminInput id="manual-size" label="ზომა" maxLength={120} value={active.size} disabled={disabled} onChange={e=>variant({size:e.target.value})}/>
        <AdminInput id="manual-colour" label="ფერი" maxLength={120} value={active.colour} disabled={disabled} onChange={e=>variant({colour:e.target.value})}/>
      </div>
      <details><summary className="cursor-pointer text-sm">დამატებითი კოდები</summary><div className="grid gap-3 sm:grid-cols-2"><AdminInput id="manual-artic" label="არტიკული" maxLength={200} value={active.artic} disabled={disabled} onChange={e=>variant({artic:e.target.value})}/><AdminInput id="manual-grouping" label="ძველი დაჯგუფების კოდი (არასავალდებულო)" maxLength={200} value={active.groupingCode} disabled={disabled} onChange={e=>variant({groupingCode:e.target.value})}/></div></details>
      {family.variants.length>1&&<div><AdminButton variant="danger" disabled={disabled} onClick={()=>{if(active.parts.length&&!window.confirm("ამ ვარიანტის მონახაზი წაიშლება. გაგრძელება?"))return;const rest=family.variants.filter(v=>v.id!==active.id);edit({variants:rest});setSelected(rest[0].id);}}>ვარიანტის ამოღება</AdminButton></div>}
    </section>
    <section className="ad-card grid gap-3">
      <h2 className="ad-card-title">3. ERP შემადგენლობა — {active.barcode||"არჩეული ვარიანტი"}</h2>
      <p className="ad-hint">მარტივი პროდუქტი: ერთი კომპონენტი. კომპლექტი: რამდენიმე კომპონენტი და რაოდენობა თითოეულზე.</p>
      <SecondaryCodePicker key={active.id} code={active.secondaryCode??""} disabled={disabled} onCode={code=>{if(active.parts.length&&!window.confirm("კოდის შეცვლა გაასუფთავებს არჩეულ კომპონენტებს. გაგრძელება?"))return;variant({secondaryCode:code,groupingCode:"",parts:[]});}} onLoad={items=>{if(active.parts.length&&!window.confirm("ჩავანაცვლოთ მიმდინარე კომპონენტები ERP ჯგუფით?"))return false;variant({parts:items.map(x=>({erpId:x.erp_id,barcode:x.barcode!,name:x.name,quantity:"1"}))});return true;}}/>
      <ErpComponentBrowser key={active.id} selected={active.parts.map(p=>p.erpId)} disabled={disabled} onAdd={item=>{if(!item.barcode||item.source_present!==true){setError("კომპონენტს არ აქვს დადასტურებული ERP შტრიხკოდი.");return;}if(active.parts.some(p=>p.barcode===item.barcode)){setError("ეს შტრიხკოდი უკვე დამატებულია.");return;}variant({parts:[...active.parts,{erpId:item.erp_id,barcode:item.barcode,name:item.name,quantity:"1"}]});}}/>
      {active.parts.length>0?<AdminTable label="არჩეული კომპონენტები"><thead><tr><th>კომპონენტი</th><th>ERP შტრიხკოდი</th><th>რაოდენობა</th><th/></tr></thead><tbody>{active.parts.map((p,i)=><tr key={p.erpId}><td>{p.name}</td><td>{p.barcode}</td><td><AdminInput id={"manual-part-"+i} label="რაოდენობა" type="number" min={1} max={10000} value={p.quantity} disabled={disabled} onChange={e=>variant({parts:active.parts.map(x=>x.erpId===p.erpId?{...x,quantity:e.target.value}:x)})}/></td><td><AdminButton disabled={disabled} variant="danger" onClick={()=>variant({parts:active.parts.filter(x=>x.erpId!==p.erpId)})}>ამოღება</AdminButton></td></tr>)}</tbody></AdminTable>:<p className="ad-hint">მიუთითეთ დამატებითი კოდი ან აირჩიეთ ERP კომპონენტი. თუ კოდი შევსებულია და სია ცარიელია, სრული ჯგუფი გამოჩნდება პრევიუში.</p>}
    </section>
    {error&&<AdminAlert tone="danger">{error}</AdminAlert>}
    <div className="flex gap-3 items-center"><AdminButton variant="primary" disabled={disabled} onClick={preview}>გადახედვა და შენახვა</AdminButton><span className="ad-hint">შეიქმნება დამალული ვარიანტები და შემადგენლობის მონახაზები.</span></div>
  </div>;
}
