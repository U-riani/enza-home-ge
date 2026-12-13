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


// Migration 0040 seeds a single protected root category on an empty database.
// Only adopt that known, untouched seed; never reconcile arbitrary local data.
export function planSystemCategory(local,source){
  if(!local.length)return null;
  const row=local[0];
  if(local.length!==1||row.slug!=="other"||row.parent_id!==null||row.is_system!==true||
    row.is_active!==false||row.label_ka!=="სხვა"||row.label_en!=="Other"||row.sort_order!==10)
    throw new Error("Local categories contain data beyond the default migration 0040 seed. Refusing overwrite.");
  const matches=source.filter(c=>c.slug==="other"&&c.parent_id===null&&c.is_system===true);
  if(matches.length!==1)throw new Error("Source must contain exactly one protected Other category.");
  return {localId:row.id,source:matches[0]};
}
export async function adoptSystemCategory(client,plan){
  const {rows:columns}=await client.query("select column_name,is_generated,is_identity from information_schema.columns where table_schema='public' and table_name='product_categories' order by ordinal_position");
  const byName=new Map(columns.map(c=>[c.column_name,c]));
  const keys=Object.keys(plan.source);
  if(keys.some(k=>!byName.has(k)))throw new Error("Source system category has unknown local columns");
  const writable=keys.filter(k=>byName.get(k).is_generated==="NEVER"&&byName.get(k).is_identity==="NO");
  const assignments=writable.map(k=>ident(k)+"=src."+ident(k)).join(",");
  const result=await client.query("update public.product_categories as dest set "+assignments+
    " from jsonb_populate_record(null::public.product_categories,$1::jsonb) as src where dest.id=$2 and dest.slug='other' and dest.parent_id is null and dest.is_system and not dest.is_active",
    [JSON.stringify(plan.source),plan.localId]);
  if(result.rowCount!==1)throw new Error("System category changed; refusing adoption");
}


// Explicit expansion only. Existing product records, gallery edits and prices
// are never rewritten. Shared category/version identities must still agree.
export function expansionPlan(source, selected, local){
  const checkShared=(table,fields)=>{
    const expected=new Map(source[table].map(r=>[r.id,r]));
    const current=local[table];
    if(current.length!==expected.size||current.some(r=>!expected.has(r.id)||fields.some(k=>r[k]!==expected.get(r.id)[k])))
      throw new Error("Local "+table+" differs from source identities; review before expansion");
  };
  checkShared("product_categories",["slug","parent_id","is_system"]);
  checkShared("price_versions",["status","restored_from"]);
  const byId=new Map(source.products.map(p=>[p.id,p]));
  const linked=new Set(local.product_image_storage_links.map(r=>r.product_id));
  const existing=new Set();
  for(const p of local.products){
    const original=byId.get(p.id);
    if(!original||original.sku!==p.sku||original.slug!==p.slug||!linked.has(p.id))
      throw new Error("Existing product does not match an imported pilot identity; refusing expansion");
    existing.add(p.id);
  }
  const newIds=new Set(selected.products.filter(p=>!existing.has(p.id)).map(p=>p.id));
  const rows={};
  for(const table of IMPORT_ORDER){
    rows[table]=["product_categories","price_versions"].includes(table)?[]:
      selected[table].filter(r=>newIds.has(table==="products"?r.id:r.product_id));
  }
  return {rows,existing_products:existing.size,new_products:newIds.size};
}

export function pilotCoverage(plan){
  const activeVersions=new Set(plan.rows.price_versions.filter(v=>v.status==="ACTIVE").map(v=>v.id));
  const priced=new Set(plan.rows.product_prices.filter(p=>activeVersions.has(p.version_id)).map(p=>p.product_id));
  const visible=plan.rows.products.filter(p=>p.is_visible&&p.is_active);
  const groups=new Map();
  for(const p of visible)if(p.variant_group)groups.set(p.variant_group,(groups.get(p.variant_group)??0)+1);
  return {products:plan.rows.products.length,visible_active:visible.length,
    active_priced_visible:visible.filter(p=>priced.has(p.id)).length,
    visible_variant_groups_with_multiple_products:[...groups.values()].filter(n=>n>1).length,
    complete_gallery_images:plan.images.length,skipped_partial_products:plan.skipped_partial_products};
}
