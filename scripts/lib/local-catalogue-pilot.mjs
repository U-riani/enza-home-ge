import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {TABLES,validateCatalogue,imageManifest} from "./legacy-catalogue.mjs";
import {hash,publicUrl,verifiedFile,MAX_BYTES} from "./local-product-images.mjs";

export const IMPORT_ORDER=["product_categories","products","product_extra_categories","product_images","product_attributes","product_colors","price_versions","product_prices","product_image_storage_links"];
export function databaseUrl(env){
  const u=new URL(env.LOCAL_DATABASE_URL||"postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  if(!["postgresql:","postgres:"].includes(u.protocol)||!["127.0.0.1","localhost"].includes(u.hostname)||u.port!=="54322"||u.pathname!=="/postgres"||u.username!=="postgres"||u.search||u.hash)
    throw new Error("Only local Supabase PostgreSQL on loopback:54322/postgres is allowed");
  return u.href;
}
export async function loadCatalogue(folder){
  const report=JSON.parse(await readFile(join(folder,"migration-report.json"),"utf8"));
  const data={};
  for(const table of Object.keys(TABLES)){
    const raw=await readFile(join(folder,table+".json"));
    if(hash(raw)!==report.sha256?.[table+".json"])throw new Error("Export hash mismatch: "+table);
    data[table]=JSON.parse(raw.toString("utf8"));
    if(!Array.isArray(data[table])||data[table].length!==report.summary?.counts?.[table])throw new Error("Export count mismatch: "+table);
  }
  validateCatalogue(data);
  return data;
}
export function pilotPlan(data,entries,limit){
  const reconstructed=imageManifest(data);
  if(reconstructed.issues.length||JSON.stringify(reconstructed.entries)!==JSON.stringify(entries))
    throw new Error("Manifest does not match catalogue");
  const total=new Map(),selected=new Map();
  for(const e of entries)total.set(e.product_id,(total.get(e.product_id)??0)+1);
  for(const e of entries.slice(0,limit))selected.set(e.product_id,(selected.get(e.product_id)??0)+1);
  const ids=new Set([...selected].filter(([id,count])=>count===total.get(id)).map(([id])=>id));
  if(!ids.size)throw new Error("No complete product galleries in selected prefix; increase verified upload limit");
  const rows={};
  for(const table of Object.keys(TABLES)){
    rows[table]=table==="products"?data[table].filter(r=>ids.has(r.id)):
      ["product_categories","price_versions"].includes(table)?data[table]:
      data[table].filter(r=>ids.has(r.product_id));
  }
  return {rows,images:entries.filter(e=>ids.has(e.product_id)),skipped_partial_products:selected.size-ids.size};
}
export async function verifyStorage(folder,entry,manifestHash,origin,request=fetch){
  const file=await verifiedFile(folder,entry,manifestHash);
  const response=await request(publicUrl(origin,file.path),{method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000)});
  if(!response.ok){await response.body?.cancel();throw new Error("Missing verified Storage object: "+file.path+" (HTTP "+response.status+")");}
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES||size>file.bytes.length){await reader.cancel();throw new Error("Storage object size mismatch: "+file.path);}chunks.push(Buffer.from(value));}
  }finally{reader.releaseLock();}
  if(hash(Buffer.concat(chunks))!==file.digest)throw new Error("Storage object hash mismatch: "+file.path);
  return {product_id:entry.product_id,source_url:entry.source_url,storage_path:file.path,sha256:file.digest};
}
const ident=s=>'"'+s.replaceAll('"','""')+'"';
export async function insertRows(client,table,rows){
  if(!IMPORT_ORDER.includes(table))throw new Error("Unknown import table");
  if(!rows.length)return;
  const {rows:columns}=await client.query("select column_name,is_generated,is_identity from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position",[table]);
  const byName=new Map(columns.map(c=>[c.column_name,c]));
  const keys=Object.keys(rows[0]);
  for(const row of rows){
    if(Object.keys(row).length!==keys.length||keys.some(k=>!Object.hasOwn(row,k)))throw new Error("Inconsistent source columns: "+table);
  }
  const unknown=keys.filter(k=>!byName.has(k));
  if(unknown.length)throw new Error("Source columns not present locally: "+table+" "+unknown.join(", "));
  const writable=keys.filter(k=>byName.get(k).is_generated==="NEVER"&&byName.get(k).is_identity==="NO");
  const names=writable.map(ident).join(",");
  const target="public."+ident(table);
  const result=await client.query("insert into "+target+" ("+names+") select "+names+" from jsonb_populate_recordset(null::"+target+",$1::jsonb)",[JSON.stringify(rows)]);
  if(result.rowCount!==rows.length)throw new Error("Unexpected inserted row count: "+table);
}
