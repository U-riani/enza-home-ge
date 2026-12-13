import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {join} from "node:path";

export const BUCKET="product-images";
export const MAX_BYTES=4*1024*1024;
export const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
export function localSettings(env){
  const u=new URL(env.NEXT_PUBLIC_SUPABASE_URL??"");
  if(u.protocol!=="http:"||!["localhost","127.0.0.1"].includes(u.hostname)||u.port!=="54321"||u.pathname!=="/"||u.username||u.password||u.search||u.hash)
    throw new Error("Only local Supabase on loopback:54321 is allowed");
  const key=env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if(!key||/\s/.test(key))throw new Error("Missing local service role key");
  return {origin:u.origin,key};
}
export function plannedPath(entry){
  const {sku,position}=entry;
  if(typeof sku!=="string"||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(sku)||/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(sku)||!Number.isSafeInteger(position)||position<1)
    throw new Error("Unsafe SKU or position");
  const path=sku+"/"+sku+"_"+String(position).padStart(2,"0")+".webp";
  if(path!==entry.planned_path)throw new Error("Invalid planned image path");
  return path;
}
export async function loadManifest(folder){
  const report=JSON.parse(await readFile(join(folder,"migration-report.json"),"utf8"));
  const raw=await readFile(join(folder,"image-manifest.json"));
  const digest=hash(raw), manifest=JSON.parse(raw.toString("utf8"));
  if(report.sha256?.["image-manifest.json"]!==digest||!Array.isArray(manifest.entries)||manifest.entries.length!==report.image_entries||!manifest.entries.length)
    throw new Error("Export manifest verification failed");
  const seen=new Set();
  for(const entry of manifest.entries){
    const p=plannedPath(entry).toLowerCase();
    if(seen.has(p))throw new Error("Duplicate planned path");
    seen.add(p);
  }
  return {entries:manifest.entries,digest};
}
export async function verifiedFile(folder,entry,digest){
  const path=plannedPath(entry);
  const receipt=JSON.parse(await readFile(join(folder,"image-receipts",path.replace(/\.webp$/,".json")),"utf8"));
  const bytes=await readFile(join(folder,"images",path));
  if(receipt.manifest_sha256!==digest||receipt.planned_path!==path||receipt.webp_sha256!==hash(bytes)||receipt.webp_bytes!==bytes.length)
    throw new Error("Image receipt does not match file");
  if(bytes.length>MAX_BYTES||bytes.length<12||bytes.toString("ascii",0,4)!=="RIFF"||bytes.toString("ascii",8,12)!=="WEBP")
    throw new Error("Invalid or oversized WebP file");
  return {path,bytes,digest:receipt.webp_sha256};
}
export function publicUrl(origin,path){
  return origin+"/storage/v1/object/public/"+BUCKET+"/"+path.split("/").map(encodeURIComponent).join("/");
}
export async function uploadVerified(store,file,origin,request=fetch){
  const url=publicUrl(origin,file.path);
  const read=async()=>{
    const r=await request(url,{method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000)});
    if(!r.ok){
      await r.body?.cancel();
      if([400,404].includes(r.status))return null;
      throw new Error("Storage read failed: HTTP "+r.status);
    }
    const length=r.headers.get("content-length");
    if(length!==null&&Number(length)!==file.bytes.length){await r.body?.cancel();throw new Error("Existing object differs; no overwrite");}
    const reader=r.body.getReader(),chunks=[];let size=0;
    try{
      for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES||size>file.bytes.length){await reader.cancel();throw new Error("Existing object differs; no overwrite");}chunks.push(Buffer.from(value));}
    }finally{reader.releaseLock();}
    return hash(Buffer.concat(chunks));
  };
  const before=await read();
  if(before!==null){
    if(before!==file.digest)throw new Error("Existing object differs; no overwrite");
    return "reused";
  }
  const {error}=await store.upload(file.path,file.bytes,{contentType:"image/webp",cacheControl:"3600",upsert:false});
  const after=await read();
  if(after!==file.digest)throw new Error(error?"Upload failed or conflicting object; no overwrite":"Uploaded object verification failed");
  return error?"reused":"uploaded";
}
