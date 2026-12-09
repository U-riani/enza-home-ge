"use client";
import { useId, useRef, useState } from "react";
import { AdminButton, AdminIcon } from "./primitives";

export function ImportSteps({ step }: { step: 1 | 2 | 3 | 4 }) {
  return <ol className="ad-import-steps" aria-label="იმპორტის ეტაპები">
    {["ფაილის ატვირთვა","შემოწმება","დადასტურება","შედეგი"].map((label,i)=><li key={label} aria-current={step===i+1?"step":undefined} className={step>i+1?"ad-step-done":step===i+1?"ad-step-active":""}><span className="ad-step-number">{step>i+1?<AdminIcon name="check" width={16} height={16}/>:i+1}</span><span>{label}</span></li>)}
  </ol>;
}
export function ImportDropzone({ onFile, disabled=false, fileName, progress }: { onFile:(file:File)=>void; disabled?:boolean; fileName?:string|null; progress?:string|null }) {
  const id=useId();
  const input=useRef<HTMLInputElement>(null);
  const [dragging,setDragging]=useState(false);
  return <div className={"ad-dropzone"+(dragging&&!disabled?" ad-dropzone-active":"")} onDragOver={e=>{e.preventDefault();if(!disabled)setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);if(!disabled&&e.dataTransfer.files.length===1)onFile(e.dataTransfer.files[0]);}}>
    <AdminIcon name="upload" width={36} height={36}/>
    <strong>{fileName||"ატვირთეთ Excel ფაილი"}</strong>
    <p className="ad-hint">გადმოიტანეთ ერთი ფაილი ან აირჩიეთ მოწყობილობიდან · .xlsx, .xls, .csv</p>
    <input ref={input} id={id} type="file" accept=".xlsx,.xls,.csv" className="hidden" disabled={disabled} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file&&!disabled)onFile(file);}}/>
    <AdminButton icon="upload" variant="primary" disabled={disabled} onClick={()=>input.current?.click()}>ფაილის არჩევა</AdminButton>
    {progress&&<p role="status" className="ad-hint">{progress}</p>}
  </div>;
}
