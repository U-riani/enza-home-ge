import {readFile} from "node:fs/promises";
import {config} from "dotenv";
import {createClient} from "@supabase/supabase-js";
config({path:".env.local",quiet:true});
const [path,...args]=process.argv.slice(2);
if(!path||args.some(a=>a!=="--apply"))throw new Error("Usage: node scripts/import-local-component-feed.mjs snapshot.json [--apply]");
const url=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??"");
if(url.protocol!=="http:"||!["localhost","127.0.0.1"].includes(url.hostname)||url.port!=="54321"||url.pathname!=="/"||url.search||url.hash||url.username||url.password)throw new Error("Only the local Supabase API on port 54321 is allowed");
const feed=JSON.parse(await readFile(path,"utf8"));
if(feed?.complete!==true||!Number.isFinite(Date.parse(feed.captured_at))||!["items","warehouses","stock"].every(k=>Array.isArray(feed[k])&&feed[k].length))throw new Error("Expected a non-empty complete snapshot with captured_at, items, warehouses, stock");
const validCode=v=>typeof v==="string"&&v.length>0&&v.length<=200&&v.trim()===v;
const ids=new Set(),warehouses=new Set(),stock=new Set();
for(const row of feed.items){
  if(!validCode(row?.erp_id)||ids.has(row.erp_id)||typeof row.name!=="string"||!row.name.trim()||row.name.trim().length>500||["barcode","internal_code","secondary_barcode","master_product_id"].some(k=>row[k]!=null&&typeof row[k]!=="string")||["internal_code","secondary_barcode","master_product_id"].some(k=>!Object.hasOwn(row,k)))throw new Error("Invalid/duplicate ERP item");
  ids.add(row.erp_id);
}
for(const row of feed.warehouses){
  if(!validCode(row?.warehouse_id)||warehouses.has(row.warehouse_id)||typeof row.name!=="string"||!row.name.trim()||row.name.trim().length>500||typeof row.sellable!=="boolean")throw new Error("Invalid/duplicate warehouse");
  warehouses.add(row.warehouse_id);
}
for(const row of feed.stock){
  const id=JSON.stringify([row?.erp_id,row?.warehouse_id]);
  if(!ids.has(row?.erp_id)||!warehouses.has(row?.warehouse_id)||stock.has(id)||!Number.isInteger(row.quantity)||row.quantity<0||row.quantity>2147483647)throw new Error("Invalid/duplicate stock row");
  stock.add(id);
}
console.log("Local target:",url.origin,"|",ids.size,"items,",warehouses.size,"warehouses,",stock.size,"stock rows");
if(!args.includes("--apply"))console.log("Dry run. No changes made.");
else {
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!key)throw new Error("Missing local service role key");
  const client=createClient(url.origin,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await client.rpc("import_component_feed",{p_feed:feed});
  if(error)throw new Error(error.message);
  console.log("Snapshot imported:",data);
}
