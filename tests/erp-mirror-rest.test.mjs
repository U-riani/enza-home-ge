import test from "node:test";
import assert from "node:assert/strict";
import {mirrorSettings,exportProducts,productSummary,readPage} from "../scripts/lib/erp-mirror-rest.mjs";
const settings=mirrorSettings({ERP_SUPABASE_URL:"https://example.supabase.co",ERP_SUPABASE_READ_KEY:"sb_publishable_example"});
const item=(id,article="A")=>({product_id:id,product_name:"Part "+id,barcode:"00"+id,internal_code:article,secondary_barcode:null,master_product_id:"M"});
function fake(pages){
  let i=0;
  return async (url,init)=>{
    assert.equal(init.method,"GET");assert.equal(init.redirect,"error");
    assert.equal(url.origin,settings.origin);assert.equal(url.pathname,"/rest/v1/enza_products");
    assert.equal(url.searchParams.get("order"),"product_id.asc");
    const p=pages[i++];assert.ok(p,"unexpected page request");
    assert.equal(Number(url.searchParams.get("offset")),p.offset);
    return new Response(JSON.stringify(p.rows),{status:p.status??200,headers:{"content-range":"*/"+p.total}});
  };
}
test("separate key priority and JWT headers",()=>{
  assert.equal(settings.headers.Authorization,undefined);
  const old=mirrorSettings({ERP_SUPABASE_URL:"https://example.supabase.co",ERP_SUPABASE_ANON_KEY:"a.b.c",ERP_SUPABASE_SERVICE_ROLE_KEY:"ignored"});
  assert.equal(old.headers.Authorization,"Bearer a.b.c");
  assert.throws(()=>mirrorSettings({ERP_SUPABASE_URL:"http://localhost:54321",ERP_SUPABASE_READ_KEY:"x"}));
});
test("pagination honors actual page size and preserves codes",async()=>{
  const rows=await exportProducts(settings,fake([{offset:0,total:3,rows:[item("1"),item("2")]},{offset:2,total:3,rows:[item("3","")]}]));
  assert.equal(rows[0].barcode,"001");assert.equal(rows.length,3);
  assert.deepEqual(productSummary(rows).internal_code,{populated:2,distinct:1,multiple_rows:1});
});
test("reject changed count, duplicate ids and empty results",async()=>{
  await assert.rejects(exportProducts(settings,fake([{offset:0,total:2,rows:[item("1")]},{offset:1,total:3,rows:[item("2")]}])),/count changed/);
  await assert.rejects(exportProducts(settings,fake([{offset:0,total:2,rows:[item("1"),item("1")]}])),/duplicate/);
  await assert.rejects(exportProducts(settings,fake([{offset:0,total:0,rows:[]}])) ,/No readable/);
});
test("fail closed on HTTP errors",async()=>{
  await assert.rejects(exportProducts(settings,fake([{offset:0,total:0,rows:[],status:403}])),/HTTP 403/);
  await assert.rejects(readPage(settings,"unknown"),/Unknown mirror table/);
});
