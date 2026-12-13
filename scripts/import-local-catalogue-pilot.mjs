// Local-only representative catalogue. Dry-run executes real constraints then rolls back.
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {parse} from "dotenv";
import pg from "pg";
import {localSettings,loadManifest} from "./lib/local-product-images.mjs";
import {databaseUrl,loadCatalogue,pilotPlan,verifyStorage,insertRows,IMPORT_ORDER,planSystemCategory,adoptSystemCategory,expansionPlan,pilotCoverage} from "./lib/local-catalogue-pilot.mjs";

async function main(){
  const [label,...args]=process.argv.slice(2);
  const limits=args.filter(a=>a.startsWith("--limit="));
  if(!label||!/^[a-z0-9][a-z0-9_-]{0,60}$/i.test(label)||limits.length!==1||args.some(a=>!["--apply","--expand","--inspect-plan"].includes(a)&&!a.startsWith("--limit=")))
    throw new Error("Use catalogue-01 --limit=20 [--inspect-plan | --expand [--apply] | --apply]");
  const limit=Number(limits[0].slice(8)),apply=args.includes("--apply"),expand=args.includes("--expand"),inspect=args.includes("--inspect-plan");
  if(inspect&&(apply||expand))throw new Error("--inspect-plan cannot be combined with writes or expansion");
  if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw new Error("Pilot limit must be 1–500 images");
  const env=parse(await readFile(".env.local","utf8")),settings=localSettings(env),db=databaseUrl(env);
  const folder=join("legacy-exports",label),{entries,digest}=await loadManifest(folder);
  const data=await loadCatalogue(folder);
  const plan=pilotPlan(data,entries,limit);
  console.log("Selected catalogue coverage:",JSON.stringify(pilotCoverage(plan),null,2));
  if(inspect){console.log("Offline plan only. No image or database checks, no writes.");return;}
  plan.rows.product_image_storage_links=[];
  for(const entry of plan.images)plan.rows.product_image_storage_links.push(await verifyStorage(folder,entry,digest,settings.origin));
  console.log("Local database only |",apply?"APPLY":"ROLLBACK DRY RUN");
  console.log(JSON.stringify({counts:Object.fromEntries(IMPORT_ORDER.map(t=>[t,plan.rows[t].length])),
    skipped_partial_products:plan.skipped_partial_products,products:plan.rows.products.map(p=>({sku:p.sku,slug:p.slug,visible:p.is_visible,active:p.is_active}))},null,2));
  const client=new pg.Client({connectionString:db,ssl:false,connectionTimeoutMillis:5000,statement_timeout:120000});
  await client.connect();
  try{
    const check=await client.query("select current_database() as db,current_user as role,to_regclass('public.product_image_storage_links') as links");
    if(check.rows[0]?.db!=="postgres"||check.rows[0]?.role!=="postgres"||!check.rows[0]?.links)throw new Error("Apply local migration 0048 first");
    await client.query("BEGIN");
    try{
      await client.query("LOCK TABLE "+IMPORT_ORDER.map(t=>"public."+t).join(",")+" IN SHARE ROW EXCLUSIVE MODE");
      const {rows:localProducts}=await client.query("select id,sku,slug from public.products order by id");
      if(expand&&localProducts.length){
        const local={products:localProducts};
        for(const table of ["product_categories","price_versions","product_image_storage_links"]){
          local[table]=(await client.query("select * from public."+table)).rows;
        }
        const expansion=expansionPlan(data,plan.rows,local);
        console.log("Expansion:",JSON.stringify({existing_products:expansion.existing_products,new_products:expansion.new_products,insert_counts:Object.fromEntries(IMPORT_ORDER.map(t=>[t,expansion.rows[t].length]))},null,2));
        for(const table of IMPORT_ORDER)await insertRows(client,table,expansion.rows[table]);
      }else{
      for(const table of IMPORT_ORDER.filter(t=>t!=="product_categories")){
        const {rows}=await client.query("select count(*)::int as n from public."+table);
        if(rows[0].n)throw new Error("Local catalogue is not empty: "+table+". Refusing overwrite or deletion.");
      }
      const {rows:localCategories}=await client.query("select * from public.product_categories order by id");
      const adoption=planSystemCategory(localCategories,plan.rows.product_categories);
      if(adoption){
        console.log("Adopting migration 0040 system category Other; retaining source UUID:",adoption.source.id);
        await adoptSystemCategory(client,adoption);
      }
      for(const table of IMPORT_ORDER){
        const batch=table==="product_categories"&&adoption?plan.rows[table].filter(r=>r.id!==adoption.source.id):plan.rows[table];
        await insertRows(client,table,batch);
      }
      }
      // Source price-version counters describe the full source, not this subset.
      // Keep them unchanged as provenance; this is not a complete pricing import.
      if(apply){
        await client.query("COMMIT");
        console.log("Pilot catalogue committed. No ERP stock, orders or customers imported.");
      }else{
        await client.query("ROLLBACK");
        console.log("Dry run passed actual database constraints; all changes rolled back.");
      }
    }catch(e){await client.query("ROLLBACK");throw e;}
  }finally{await client.end();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
