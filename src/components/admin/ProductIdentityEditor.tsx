"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {AdminAlert,AdminButton,AdminInput,AdminStatus} from "./ui/primitives";
import {PRODUCT_CODE_FIELDS,codesFromInputs,sameProductCodes,parseProductCodes,type ProductCodes,type ProductIdentity} from "@/modules/catalogue/product-identity";

const LABELS={barcode:"შტრიხკოდი",artic:"არტიკული",grouping_code:"ERP დამატებითი კოდი / დაჯგუფება"} as const;
const HINTS={barcode:"კომერციული პროდუქტის უნიკალური კოდი.",artic:"დამოუკიდებელი ERP არტიკული; არ განსაზღვრავს შემადგენლობას.",grouping_code:"ERP Secondary Code-ის მითითება. არსებული კოდის შეცვლა არ ცვლის შემადგენლობას ავტომატურად."} as const;
const inputs=(c:ProductCodes)=>({barcode:c.barcode??"",artic:c.artic??"",grouping_code:c.grouping_code??""});
const endpoint="/api/admin/products/identity";
export function ProductIdentityEditor({productId,initial}:{productId:string;initial:ProductCodes}){
  const router=useRouter();
  const [saved,setSaved]=useState(initial);
  const [draft,setDraft]=useState(()=>inputs(initial));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [confirm,setConfirm]=useState(false);
  let codes:ProductCodes|null=null;
  try{codes=codesFromInputs(draft);}catch{/* validation displayed below */}
  const dirty=PRODUCT_CODE_FIELDS.some(key=>draft[key]!==inputs(saved)[key]);
  async function request(init?:RequestInit){
    const res=await fetch(endpoint+"?product_id="+encodeURIComponent(productId),{...init,cache:"no-store"});
    const data=await res.json();
    if(!res.ok)throw Error(data.error??"მოთხოვნა ვერ შესრულდა.");
    if((data as ProductIdentity).product_id!==productId)throw Error("პროდუქტის იდენტიფიკატორი არ ემთხვევა.");
    return parseProductCodes({barcode:data.barcode,artic:data.artic,grouping_code:data.grouping_code},{expected:true});
  }
  async function reload(){
    if(dirty&&!window.confirm("შეუნახავი ცვლილებები გაუქმდება. გაგრძელება?"))return;
    setBusy(true);setError("");setNotice("");setConfirm(false);
    try{const current=await request();setSaved(current);setDraft(inputs(current));router.refresh();}
    catch(e){setError(e instanceof Error?e.message:"მონაცემები ვერ ჩაიტვირთა.");}
    finally{setBusy(false);}
  }
  async function save(){
    if(!codes||busy||sameProductCodes(codes,saved))return;
    if(codes.barcode!==saved.barcode&&!confirm){setConfirm(true);return;}
    setBusy(true);setError("");setNotice("");
    try{
      const current=await request({method:"POST",headers:{"Content-Type":"application/json","x-product-identity":"1"},body:JSON.stringify({product_id:productId,expected:saved,codes})});
      setSaved(current);setDraft(inputs(current));setConfirm(false);setNotice("პროდუქტის კოდები შენახულია.");router.refresh();
    }catch(e){setError(e instanceof Error?e.message:"კოდები ვერ შეინახა.");setConfirm(false);}
    finally{setBusy(false);}
  }
  return <section className="border border-line p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="ad-card-title">პროდუქტის კოდები</h2><AdminStatus tone={saved.barcode?"success":"warning"}>{saved.barcode?"შტრიხკოდი მინიჭებულია":"შტრიხკოდი მიუნიჭებელია"}</AdminStatus></div>
    <p className="ad-hint">სამივე კოდი დამოუკიდებელია. ცვლილება არ ქმნის და არ ადასტურებს ERP შემადგენლობას.</p>
    {error&&<AdminAlert tone="danger">{error}</AdminAlert>}{notice&&<AdminAlert tone="success">{notice}</AdminAlert>}
    <div className="grid gap-3 md:grid-cols-3">{PRODUCT_CODE_FIELDS.map(key=><AdminInput key={key} id={"identity-"+key} label={LABELS[key]} hint={HINTS[key]} type="text" maxLength={200} autoComplete="off" value={draft[key]} disabled={busy} onChange={e=>{setDraft(d=>({...d,[key]:e.target.value}));setConfirm(false);setNotice("");}}/>)}</div>
    {!codes&&<AdminAlert tone="warning">კოდები უნდა იყოს ტექსტი, ზედმეტი საწყისი ან ბოლო გამოტოვების გარეშე. ცარიელი ველი ნიშნავს მიუნიჭებელ კოდს.</AdminAlert>}
    {confirm&&<AdminAlert tone="warning">შტრიხკოდი შეიცვლება: {saved.barcode??"—"} → {codes?.barcode??"—"}. გადაამოწმეთ მნიშვნელობა და დაადასტურეთ ცვლილება. არსებული შეკვეთები და ERP შემადგენლობა არ შეიცვლება.</AdminAlert>}
    <div className="flex flex-wrap gap-2">
      <AdminButton variant="primary" disabled={busy||!dirty||!codes} onClick={()=>void save()}>{busy?"მუშავდება…":confirm?"ვადასტურებ და ვინახავ":"კოდების შენახვა"}</AdminButton>
      <AdminButton disabled={busy||!dirty} onClick={()=>{setDraft(inputs(saved));setConfirm(false);setError("");setNotice("");}}>გაუქმება</AdminButton>
      <AdminButton icon="refresh" disabled={busy} onClick={()=>void reload()}>განახლება</AdminButton>
    </div>
  </section>;
}
