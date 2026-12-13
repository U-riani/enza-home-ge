// Read-only export from the existing Supabase ERP mirror, never direct APEX.
import {readFile,writeFile} from "node:fs/promises";
import {config} from "dotenv";
import pg from "pg";
config({path:".env.erp.local",quiet:true});
const inspect=process.argv.includes("--inspect");
const out=process.argv.find(a=>a.startsWith("--out="))?.slice(6);
if(!inspect&&!out)throw new Error("Use --inspect or --out=path.json");
const required=k=>{const v=process.env[k]?.trim();if(!v)throw new Error("Missing "+k);return v;};
const port=Number(required("ERP_DB_PORT"));
if(!Number.isInteger(port)||port<1||port>65535)throw new Error("Invalid ERP_DB_PORT");
const ca=await readFile(process.env.ERP_CA_FILE || new URL("./erp-mirror-ca.pem",import.meta.url),"utf8");
const client=new pg.Client({host:required("ERP_DB_HOST"),port,database:required("ERP_DB_NAME"),user:required("ERP_DB_USER"),password:required("ERP_DB_PASSWORD"),ssl:{rejectUnauthorized:true,...(ca?{ca}:{})},connectionTimeoutMillis:15000,statement_timeout:60000});
const q=async(sql,params)=> (await client.query(sql,params)).rows;
const code=v=>{if(v==null)return null;const s=String(v).trim();return s||null;};
const sellable=new Set(["1610050100","1610050200","1610050300","1610050400","1610051100","1610888600"]);
await client.connect();
try {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const columns=await q("select table_name,column_name,data_type from information_schema.columns where table_schema='public' and table_name in ('enza_products','enza_warehouses','live_quantities') order by table_name,ordinal_position");
  if(inspect){console.table(columns);await client.query("ROLLBACK");}
  else {
    const names=new Set(columns.filter(c=>c.table_name==="enza_products").map(c=>c.column_name));
    for(const field of ["product_id","barcode","internal_code","secondary_barcode","master_product_id","product_name"]){if(!names.has(field))throw new Error("Missing mirror column: "+field);}
    const stamp=(await q("select transaction_timestamp()::text as captured_at"))[0].captured_at;
    const items=(await q("select product_id::text as erp_id,barcode::text,product_name::text as name,internal_code::text,secondary_barcode::text,master_product_id::text from public.enza_products order by product_id")).map(r=>({...r,erp_id:code(r.erp_id),barcode:code(r.barcode),internal_code:code(r.internal_code),secondary_barcode:code(r.secondary_barcode),master_product_id:code(r.master_product_id),name:code(r.name)}));
    const warehouses=(await q("select warehouse_id::text,warehouse_name::text as name from public.enza_warehouses order by warehouse_id")).map(r=>({warehouse_id:code(r.warehouse_id),name:code(r.name),sellable:sellable.has(code(r.warehouse_id))}));
    const stock=(await q("select product_id::text as erp_id,warehouse_id::text,live_qty::text as quantity from public.live_quantities order by product_id,warehouse_id")).map(r=>{
      if(!/^[0-9]+(?:\.0+)?$/.test(r.quantity??""))throw new Error("Negative/fractional/unknown physical quantity; review source before importing");
      const quantity=Number(r.quantity);
      if(!Number.isInteger(quantity)||quantity>2147483647)throw new Error("Invalid physical quantity");
      return {erp_id:code(r.erp_id),warehouse_id:code(r.warehouse_id),quantity};
    });
    if(!items.length||!warehouses.length||!stock.length)throw new Error("Empty ERP feed refused");
    await client.query("COMMIT");
    await writeFile(out,JSON.stringify({complete:true,captured_at:new Date(stamp).toISOString(),items,warehouses,stock},null,2),{flag:"wx",mode:0o600});
    console.log("Read-only Supabase mirror export:",items.length,"items,",warehouses.length,"warehouses,",stock.length,"stock rows. Review before import.");
  }
}finally{await client.end();}
