// Local-only importer. Accepts an authorized, normalized JSON export, not
// production credentials. Dry-run by default; identifiers must be strings.
import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
config({ path: ".env.local", quiet: true });
const [path, ...args] = process.argv.slice(2);
if (!path || args.some(a=>a!=="--apply")) throw new Error("Usage: node scripts/import-local-erp-items.mjs <file.json> [--apply]");
const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
if (url.protocol !== "http:" || !["localhost","127.0.0.1"].includes(url.hostname) || url.port !== "54321" || url.pathname !== "/" || url.search || url.hash || url.username || url.password) throw new Error("Only local Supabase API on port 54321 is allowed");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) throw new Error("Missing local service role key");
const input = JSON.parse(await readFile(path,"utf8"));
if (!Array.isArray(input) || !input.length) throw new Error("Expected a nonempty JSON array");
const seen = new Set();
const code = (v,field,max=200) => {
  if(v === null || v === undefined) return null;
  if(typeof v !== "string" || !v.trim() || v.trim().length>max) throw new Error("Invalid "+field);
  return v.trim();
};
const optionalCode=(v,field)=>typeof v==="string"&&!v.trim()?null:code(v,field);
const rows=input.map(row=>{
  if(!row || typeof row!=="object" || ["internal_code","secondary_barcode","master_product_id"].some(k=>!Object.hasOwn(row,k))) throw new Error("Invalid row; use actual mirror fields");
  const erp_id=code(row.product_id??row.erp_id,"product_id"), name=code(row.product_name??row.name,"product_name",500);
  if(!erp_id||!name||seen.has(erp_id)) throw new Error("Missing or duplicate ERP ID");
  seen.add(erp_id);
  return {erp_id,name,barcode:optionalCode(row.barcode,"barcode"),internal_code:optionalCode(row.internal_code,"internal_code"),secondary_barcode:optionalCode(row.secondary_barcode,"secondary_barcode"),master_product_id:optionalCode(row.master_product_id,"master_product_id")};
});
console.log("Local API:",url.origin,"| validated rows:",rows.length);
if(args.includes("--apply")){
  const client=createClient(url.origin,key,{auth:{persistSession:false,autoRefreshToken:false}});
  let written=0;
  for(let i=0;i<rows.length;i+=250){
    const batch=rows.slice(i,i+250);
    const {error}=await client.from("erp_items").upsert(batch,{onConflict:"erp_id"});
    if(error) throw new Error("Stopped after "+written+" rows; rerun safely after fixing: "+error.message);
    written+=batch.length;
  }
  console.log("Imported:",written);
}else console.log("Dry run. No writes; rerun with --apply to import.");
