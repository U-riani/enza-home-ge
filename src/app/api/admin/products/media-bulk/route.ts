import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {createHash} from "node:crypto";
import {requirePermission} from "@/lib/staff-admin";
import {selectAdmin,insertAdmin} from "@/lib/admin-db";
import {BULK_MEDIA_LIMIT,BULK_MEDIA_MAX_BYTES,planMedia,isWebpContainer} from "@/lib/product-media-bulk";
import {storageImageUrl} from "@/lib/product-image-storage";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status});
const sha=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
function localOrigin(){
  try{
    const u=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??"");
    if(u.protocol==="http:"&&["127.0.0.1","localhost"].includes(u.hostname)&&u.port==="54321"&&u.pathname==="/"&&!u.search&&!u.hash&&!u.username&&!u.password)return u.origin;
  }catch{}
  return null;
}
async function existingHash(url:string):Promise<string|null>{
  const r=await fetch(url,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!r.ok){
    await r.body?.cancel();
    if(r.status===404||r.status===400)return null;
    throw new Error("Storage read failed");
  }
  const reader=r.body?.getReader();
  if(!reader)throw new Error("Storage response missing");
  const hash=createHash("sha256");let size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      size+=value.length;if(size>BULK_MEDIA_MAX_BYTES){await reader.cancel();throw new Error("Existing object exceeds limit");}
      hash.update(value);
    }
    return hash.digest("hex");
  }finally{reader.releaseLock();}
}
export async function POST(req:Request){
  const gate=await requirePermission("catalogue.edit");
  if(!gate.ok)return json({error:gate.error},gate.status);
  if(req.headers.get("x-product-media")!=="1")return json({error:"არასწორი მოთხოვნა."},400);
  const origin=localOrigin(),key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!origin||!key)return json({error:"ეს საცდელი ფუნქცია მხოლოდ ლოკალურ Supabase-ზე მუშაობს."},403);
  try{
    if(req.headers.get("content-type")?.startsWith("application/json")){
      const length=Number(req.headers.get("content-length")??0);
      if(length>65536)return json({error:"ზედმეტად დიდი მოთხოვნა."},413);
      const raw=await req.text();
      if(raw.length>65536)return json({error:"ზედმეტად დიდი მოთხოვნა."},413);
      const body=JSON.parse(raw);
      if(!Array.isArray(body?.files)||body.files.length<1||body.files.length>BULK_MEDIA_LIMIT||body.files.some((f:unknown)=>!f||typeof f!=="object"||typeof (f as {name?:unknown}).name!=="string"||typeof (f as {size?:unknown}).size!=="number"))
        return json({error:"არასწორი ფაილების სია."},400);
      const plan=planMedia(body.files.map((f:{name:string;size:number})=>({name:f.name,size:f.size})));
      const skus=[...new Set(plan.filter(r=>!r.problem&&r.sku).map(r=>r.sku!))];
      const found=new Set<string>();
      for(let i=0;i<skus.length;i+=40){
        const batch=skus.slice(i,i+40);
        const rows=await selectAdmin<{sku:string}[]>("products?select=sku&sku=in.("+batch.map(encodeURIComponent).join(",")+")");
        for(const row of rows)found.add(row.sku);
      }
      return json({rows:plan.map(row=>({...row,matched:row.sku!==null&&found.has(row.sku)}))});
    }
    const length=Number(req.headers.get("content-length")??0);
    if(length>BULK_MEDIA_MAX_BYTES+65536)return json({error:"ფაილი 4 MiB-ზე დიდია."},413);
    const form=await req.formData();
    const file=form.get("file");
    if(!(file instanceof File))return json({error:"ფაილი არ არის."},400);
    const [plan]=planMedia([{name:file.name,size:file.size}]);
    if(plan.problem||!plan.path)return json({error:plan.problem??"არასწორი ფაილი."},400);
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!isWebpContainer(bytes))return json({error:"საჭიროა სწორი, არაანიმაციური WebP ფაილი."},400);
    const url=storageImageUrl(origin,plan.path);
    if(!url)return json({error:"არასწორი მისამართი."},400);
    const digest=sha(bytes),before=await existingHash(url);
    if(before!==null){
      if(before!==digest)return json({error:"ამ მისამართზე სხვა ფოტო არსებობს. გადაწერა აკრძალულია."},409);
      return json({status:"reused",path:plan.path});
    }
    const client=createClient(origin,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const {error}=await client.storage.from("product-images").upload(plan.path,bytes,{contentType:"image/webp",cacheControl:"3600",upsert:false});
    const after=await existingHash(url);
    if(after!==digest)return json({error:error?"ატვირთვა ვერ მოხერხდა ან ფაილი უკვე არსებობს.":"ატვირთული ფაილი ვერ შემოწმდა."},409);
    let auditWarning=false;
    if(!error){
      try{await insertAdmin("audit_log",{entity_type:"product_media",entity_id:plan.path,action:"INSERT",changed_by:gate.by,reason:"staged product image upload"});}
      catch{auditWarning=true;}
    }
    return json({status:error?"reused":"uploaded",path:plan.path,auditWarning});
  }catch{
    return json({error:"ფაილების შემოწმება ან ატვირთვა ვერ მოხერხდა. გადაამოწმეთ ლოკალური საცავი."},503);
  }
}
