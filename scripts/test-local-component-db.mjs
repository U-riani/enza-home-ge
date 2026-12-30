// Runs rollback-only SQL acceptance checks on the local Supabase PostgreSQL.
import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import pg from "pg";
config({path:".env.local",quiet:true});
const url=new URL(process.env.LOCAL_DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
if(!["postgresql:","postgres:"].includes(url.protocol)||!["127.0.0.1","localhost"].includes(url.hostname)||
  url.port!=="54322"||url.pathname!=="/postgres"||url.username!=="postgres"||url.search||url.hash){
  throw new Error("Refusing non-default local Supabase database target (loopback:54322/postgres as postgres).");
}
const client=new pg.Client({connectionString:url.href,ssl:false,connectionTimeoutMillis:5000,statement_timeout:120000});
client.on("notice",n=>{if(n.severity==="NOTICE")console.log(n.message);});
const tests=["supabase/tests/erp_component_drafts.sql","supabase/tests/component_inventory_allocations.sql","supabase/tests/master_storage_images.sql","supabase/tests/extended_product_master.sql","supabase/tests/product_media_library.sql","supabase/tests/product_gallery_management.sql","supabase/tests/approved_product_compositions.sql","supabase/tests/local_erp_component_sync.sql","supabase/tests/erp_component_browser.sql","supabase/tests/product_identity_foundation.sql","supabase/tests/product_identity_api.sql","supabase/tests/barcode_product_master.sql","supabase/tests/composition_product_master.sql","supabase/tests/variant_composition_master.sql","supabase/tests/secondary_composition_master.sql"];
await client.connect();
try{
  const {rows}=await client.query("select current_database() as db, current_user as role, to_regprocedure('public.search_erp_group(text,text)') as allocator");
  if(rows[0]?.db!=="postgres"||rows[0]?.role!=="postgres"||!rows[0]?.allocator)throw new Error("Local database or migration 0046 not ready.");
  for(const path of tests){
    console.log("Running",path);
    try{await client.query(await readFile(new URL("../"+path,import.meta.url),"utf8"));}
    finally{await client.query("ROLLBACK");}
  }
  console.log("Local ERP component database acceptance checks passed; all test data rolled back.");
}finally{await client.end();}
