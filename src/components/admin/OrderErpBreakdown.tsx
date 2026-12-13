"use client";
import {useEffect,useState} from "react";
import {AdminAlert,AdminButton,AdminTable} from "@/components/admin/ui/primitives";
type Allocation={order_item_id:string;sku:string;product_name:string;erp_id:string;warehouse_id:string;warehouse_name:string;name:string;barcode:string|null;internal_code:string|null;secondary_barcode:string|null;master_product_id:string|null;required_per_unit:number;website_units:number;physical_quantity:number;mapping_revision:number};
export function OrderErpBreakdown({orderId}:{orderId:string}){
  const [rows,setRows]=useState<Allocation[]|null>(null);
  const [error,setError]=useState("");
  const [reload,setReload]=useState(0);
  const [copied,setCopied]=useState(false);
  useEffect(()=>{
    const c=new AbortController();setRows(null);setError("");setCopied(false);
    fetch("/api/admin/orders/"+encodeURIComponent(orderId)+"/erp-components",{signal:c.signal})
      .then(async res=>{const data=await res.json();if(!res.ok)throw new Error(data.error??"ვერ ჩაიტვირთა.");if(!c.signal.aborted)setRows(data.components);})
      .catch(err=>{if(!c.signal.aborted)setError(String(err.message??err));});
    return()=>c.abort();
  },[orderId,reload]);
  const copy=async()=>{
    if(!rows?.length)return;
    // Plain-text TSV; prefix formula-like spreadsheet values.
    const safe=(v:unknown)=>{const s=String(v??"").replace(/[\t\r\n]/g," ");return /^[\s]*[=+@-]/.test(s)?"'"+s:s;};
    const lines=[["Website SKU","ERP ID","Barcode","Internal code (article)","Secondary barcode","Master product ID","Warehouse","Quantity"],...rows.map(r=>[r.sku,r.erp_id,r.barcode,r.internal_code,r.secondary_barcode,r.master_product_id,r.warehouse_name,r.physical_quantity])];
    try{await navigator.clipboard.writeText(lines.map(row=>row.map(safe).join("\t")).join("\n"));setCopied(true);}
    catch{setError("კოპირება ვერ მოხერხდა.");}
  };
  return <section className="space-y-2 border border-line p-3">
    <h3 className="font-semibold text-sm">ERP კომპონენტები</h3>
    {error&&<><AdminAlert tone="danger">{error}</AdminAlert><AdminButton onClick={()=>setReload(v=>v+1)}>განახლება</AdminButton></>}
    {!error&&rows===null&&<p role="status" className="text-sm">იტვირთება…</p>}
    {rows?.length===0&&<AdminAlert tone="info">ამ შეკვეთისთვის ERP კომპონენტების შენახული მონაცემები არ არსებობს. ძველი APEX კოდი იხილეთ პროდუქტის პოზიციაზე.</AdminAlert>}
    {!!rows?.length&&<>
      <AdminAlert tone="warning">შენახული სატესტო განაწილება — არ გამოიყენოთ APEX-ში რეალური გაყიდვის გასატარებლად. ფასების განაწილება და დაბრუნებები ჯერ არ არის ჩართული.</AdminAlert>
      <AdminTable label="შეკვეთის ERP კომპონენტები">
        <thead><tr><th>საიტის პროდუქტი</th><th>ERP კომპონენტი</th><th>შტრიხკოდი</th><th>არტიკული</th><th>დამატებითი ჯგუფი</th><th>Master ID</th><th>საწყობი</th><th>რაოდ.</th></tr></thead>
        <tbody>{rows.map(r=><tr key={r.order_item_id+"|"+r.erp_id+"|"+r.warehouse_id}><td>{r.product_name}<br/><small>{r.sku}</small></td><td>{r.name}<br/><small>{r.erp_id}</small></td><td>{r.barcode??"—"}</td><td>{r.internal_code??"—"}</td><td>{r.secondary_barcode??"—"}</td><td>{r.master_product_id??"—"}</td><td>{r.warehouse_name}</td><td>{r.physical_quantity}</td></tr>)}</tbody>
      </AdminTable>
      <AdminButton onClick={()=>void copy()}>{copied?"კოპირებულია":"კომპონენტების კოპირება"}</AdminButton>
    </>}
  </section>;
}
