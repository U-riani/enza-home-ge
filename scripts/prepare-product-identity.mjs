// Local-only, reviewable barcode transition. Never modifies SKU, Artic or grouping.
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {localSettings} from "./sync-local-erp-source.mjs";

export function parseArgs(args){
  if(!args.length)return {apply:false};
  if(args.length===2&&args.includes("--apply")){
    const token=args.find(a=>a.startsWith("--plan="))?.slice(7);
    if(token&&/^[a-f0-9]{64}$/.test(token))return {apply:true,token};
  }
  throw Error("Usage: node scripts/prepare-product-identity.mjs [--apply --plan=REVIEWED_SHA256]");
}

export function summarizePlan(rows){
  if(!rows.length)throw Error("No website products to review");
  const sorted=[...rows].sort((a,b)=>a.product_id<b.product_id?-1:a.product_id>b.product_id?1:0);
  const counts={};
  for(const row of sorted)counts[row.status]=(counts[row.status]??0)+1;
  const eligible=sorted.filter(r=>r.status==="eligible_barcode_backfill");
  const examples={};
  for(const row of sorted){
    const list=examples[row.status]??(examples[row.status]=[]);
    if(list.length<5)list.push(row);
  }
  return {total:sorted.length,counts,eligible:eligible.length,
    plan:createHash("sha256").update(JSON.stringify(sorted)).digest("hex"),examples};
}

export async function runTransition(client,options,log=console.log){
  await client.query("BEGIN");
  try{
    await client.query("SET LOCAL lock_timeout = '10s'");
    // Lock source and commercial catalogue against concurrent writes before planning.
    await client.query("LOCK TABLE public.enza_products IN SHARE MODE");
    await client.query("LOCK TABLE public.products IN SHARE ROW EXCLUSIVE MODE");
    const {rows:[source]}=await client.query("SELECT count(*)::int AS n FROM public.enza_products");
    if(!source?.n)throw Error("Local ERP source is empty; commit the raw ERP import first");
    const {rows}=await client.query("SELECT * FROM public.v_product_identity_transition ORDER BY product_id");
    const report=summarizePlan(rows);
    log(JSON.stringify(report,null,2));
    if(!options.apply){
      await client.query("ROLLBACK");
      log("PLAN ONLY: no changes made. Review before applying.");
      return report;
    }
    if(options.token!==report.plan)throw Error("Plan changed or token incorrect; rerun review");
    // No overwrites. Only current eligible rows, checked again under the same locks.
    const result=await client.query(`WITH changed AS (
      UPDATE public.products p SET barcode=p.sku
      FROM public.v_product_identity_transition v
      WHERE p.id=v.product_id AND v.status='eligible_barcode_backfill' AND p.barcode IS NULL
      RETURNING p.id,p.barcode
    )
    INSERT INTO public.audit_log(entity_type,entity_id,action,field,new_value,changed_by,reason)
    SELECT 'product',id::text,'UPDATE','barcode',barcode,'local-identity-transition','Reviewed exact legacy SKU / unique ERP barcode match'
    FROM changed`);
    if(result.rowCount!==report.eligible)throw Error("Backfill count mismatch; rolled back");
    await client.query("COMMIT");
    log("COMMITTED: "+result.rowCount+" previously empty commercial barcodes filled. No other code or composition changed.");
    return report;
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}
}
async function main(){
  const options=parseArgs(process.argv.slice(2));
  const {parse}=await import("dotenv"),{default:pg}=await import("pg");
  const client=new pg.Client(localSettings(parse(await readFile(".env.local","utf8"))));
  console.log("Product identity transition | LOCAL PostgreSQL | "+(options.apply?"APPLY":"PLAN"));
  await client.connect();
  try{await runTransition(client,options);}finally{await client.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("Transition failed:",e.message);process.exitCode=1;});
