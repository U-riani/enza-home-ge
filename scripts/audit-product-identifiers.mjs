// Phase 3.3.1. Local database only; read-only, no exports or mutations.
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {localSettings} from "./sync-local-erp-source.mjs";

const validCode = v => typeof v==="string" && v.trim().length>0;
const indexBy = (rows,key) => {
  const index=new Map();
  for(const row of rows){
    const v=row[key]; if(!validCode(v))continue;
    const bucket=index.get(v)??[];bucket.push(row);index.set(v,bucket);
  }
  return index;
};
const countDuplicateGroups = index => [...index.values()].filter(rows=>rows.length>1).length;
const distinct = values => [...new Set(values.filter(validCode))].sort();
const matchClass = (barcode,artic) => barcode.length?(artic.length?"both":"barcode_only"):(artic.length?"artic_only":"neither");

export function auditIdentifiers(products,erp,{sampleLimit=12}={}){
  if(!products.length)throw Error("Local website catalogue is empty; import the intended catalogue first");
  if(!erp.length)throw Error("Local ERP source is empty; commit Phase 3.2.5 first");
  const erpBarcode=indexBy(erp,"barcode"),erpArtic=indexBy(erp,"internal_code"),erpGrouping=indexBy(erp,"secondary_barcode");
  const erpId=indexBy(erp,"product_id"),webBarcode=indexBy(products,"barcode");
  const trimmed=indexBy(products.map(p=>({...p,trimmed_sku:validCode(p.sku)?p.sku.trim():null})),"trimmed_sku");
  const summary={
    website_products:products.length,
    erp_components:erp.length,
    existing_barcode:{missing:0,equals_sku:0,differs_from_sku:0,blank:0},
    sku_matches_erp:{barcode_only:0,artic_only:0,both:0,neither:0},
    existing_barcode_matches_erp:{missing:0,barcode_only:0,artic_only:0,both:0,neither:0},
    proposed_barcode:{empty_or_whitespace:0,outer_whitespace:0,trim_collision:0,owned_by_other_product:0,legacy_value_conflict:0,rows_requiring_review:0},
    erp_link:{missing:0,not_in_source:0,matches_sku_barcode:0,does_not_match_sku_barcode:0},
    erp_source:{missing_barcode:erp.filter(p=>!validCode(p.barcode)).length,missing_artic:erp.filter(p=>!validCode(p.internal_code)).length,missing_grouping_code:erp.filter(p=>!validCode(p.secondary_barcode)).length,duplicate_barcode_groups:countDuplicateGroups(erpBarcode),shared_artic_groups:countDuplicateGroups(erpArtic),shared_grouping_codes:countDuplicateGroups(erpGrouping)},
    artic_candidates:{unique_erp_barcode_with_artic:0,unique_erp_barcode_without_artic:0,ambiguous_erp_barcode:0,no_erp_barcode_match:0}
  };
  const examples={migration_conflicts:[],ambiguous_erp_barcode:[],artic_only:[],both:[],unmatched:[],erp_link_mismatch:[]};
  const add=(key,row)=>{if(examples[key].length<sampleLimit)examples[key].push(row);};
  for(const p of products){
    const sku=p.sku, barcode=p.barcode;
    const b=erpBarcode.get(sku)??[], a=erpArtic.get(sku)??[];
    const kind=matchClass(b,a);summary.sku_matches_erp[kind]++;
    const row={id:p.id,sku,barcode,erp_barcode_matches:b.length,erp_artic_matches:a.length,artic_candidates:distinct(b.map(e=>e.internal_code)),grouping_candidates:distinct(b.map(e=>e.secondary_barcode))};
    if(barcode==null)summary.existing_barcode.missing++;
    else if(!validCode(barcode))summary.existing_barcode.blank++;
    else if(barcode===sku)summary.existing_barcode.equals_sku++;
    else summary.existing_barcode.differs_from_sku++;
    if(!validCode(barcode))summary.existing_barcode_matches_erp.missing++;
    else summary.existing_barcode_matches_erp[matchClass(erpBarcode.get(barcode)??[],erpArtic.get(barcode)??[])]++;
    const reasons=[];
    if(!validCode(sku)){summary.proposed_barcode.empty_or_whitespace++;reasons.push("EMPTY_SKU");}
    else {
      if(sku!==sku.trim()){summary.proposed_barcode.outer_whitespace++;reasons.push("SKU_WHITESPACE");}
      if((trimmed.get(sku.trim())??[]).length>1){summary.proposed_barcode.trim_collision++;reasons.push("TRIM_COLLISION");}
    }
    if((webBarcode.get(sku)??[]).some(other=>other.id!==p.id)){summary.proposed_barcode.owned_by_other_product++;reasons.push("BARCODE_OWNED_BY_OTHER_PRODUCT");}
    if(barcode!=null&&barcode!==sku){summary.proposed_barcode.legacy_value_conflict++;reasons.push("EXISTING_BARCODE_DIFFERS");}
    if(reasons.length){summary.proposed_barcode.rows_requiring_review++;add("migration_conflicts",{...row,reasons});}
    if(b.length>1){summary.artic_candidates.ambiguous_erp_barcode++;add("ambiguous_erp_barcode",row);}
    else if(b.length===1)summary.artic_candidates[validCode(b[0].internal_code)?"unique_erp_barcode_with_artic":"unique_erp_barcode_without_artic"]++;
    else summary.artic_candidates.no_erp_barcode_match++;
    if(kind==="artic_only")add("artic_only",row);
    if(kind==="both")add("both",row);
    if(kind==="neither")add("unmatched",row);
    if(!validCode(p.apex_product_code))summary.erp_link.missing++;
    else {
      const linked=erpId.get(p.apex_product_code)?.[0];
      if(!linked){summary.erp_link.not_in_source++;add("erp_link_mismatch",{...row,apex_product_code:p.apex_product_code,reason:"ERP_ID_NOT_IN_SOURCE"});}
      else if(linked.barcode===sku)summary.erp_link.matches_sku_barcode++;
      else {summary.erp_link.does_not_match_sku_barcode++;add("erp_link_mismatch",{...row,apex_product_code:p.apex_product_code,linked_erp_barcode:linked.barcode,reason:"LINKED_BARCODE_DIFFERS"});}
    }
  }
  return {summary,examples};
}

export async function readLocalAudit(client){
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const {rows:products}=await client.query("SELECT id,sku,barcode,apex_product_code FROM public.products ORDER BY id");
    const {rows:erp}=await client.query("SELECT product_id,barcode,internal_code,secondary_barcode FROM public.enza_products ORDER BY product_id");
    const {rows:columns}=await client.query("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND column_name ILIKE '%sku%' ORDER BY table_name,column_name");
    const {rows:[feed]}=await client.query("SELECT captured_at,item_count,warehouse_count,stock_count FROM public.erp_component_feed WHERE singleton=true");
    const result=auditIdentifiers(products,erp);
    await client.query("ROLLBACK");
    return {...result,legacy_sku_columns:columns,component_feed:feed??null};
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}
}

async function main(){
  if(process.argv.length!==2)throw Error("Usage: node scripts/audit-product-identifiers.mjs (read-only)");
  const {parse}=await import("dotenv"),{default:pg}=await import("pg");
  const settings=localSettings(parse(await readFile(".env.local","utf8")));
  const client=new pg.Client(settings);
  console.log("Product identity audit | LOCAL PostgreSQL 127.0.0.1:54322 | READ ONLY");
  await client.connect();
  try {
    const report=await readLocalAudit(client);
    console.log(JSON.stringify(report,null,2));
    console.log("AUDIT COMPLETE: no data changed. Review conflicts before replacing SKU.");
  }finally{await client.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("Identifier audit failed:",e.message);process.exitCode=1;});
