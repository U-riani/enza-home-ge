import test from "node:test";
import assert from "node:assert/strict";
import {TABLES,legacySettings,page,readTable,validateCatalogue,imageManifest} from "../scripts/lib/legacy-catalogue.mjs";
const settings=legacySettings({LEGACY_SUPABASE_URL:"https://example.supabase.co",LEGACY_SUPABASE_READ_KEY:"sb_publishable_example"});
function fake(pages){
  let i=0;
  return async(url,init)=>{
    const p=pages[i++];assert.ok(p);
    assert.equal(init.method,"GET");
    assert.equal(init.redirect,"error");
    assert.equal(url.origin,settings.origin);
    assert.equal(url.pathname,"/rest/v1/"+(p.table??"products"));
    assert.equal(url.searchParams.get("order"),TABLES[p.table??"products"]);
    assert.equal(Number(url.searchParams.get("offset")),p.offset);
    return new Response(JSON.stringify(p.rows),{status:p.status??200,headers:{"content-range":"*/"+p.total}});
  };
}
const p={id:"p1",sku:"00123",slug:"example-00123",category_id:"c1",barcode:null,is_visible:true,is_active:true,admin_image_urls:["https://example.com/manual.jpg","https://example.com/primary.jpg"]};
const gallery=[{id:"i2",product_id:"p1",url:"https://example.com/secondary.jpg",sort_order:2,is_primary:false},{id:"i1",product_id:"p1",url:"https://example.com/primary.jpg",sort_order:0,is_primary:true}];
const fixture=()=>({products:[structuredClone(p)],product_categories:[{id:"c1",parent_id:null}],product_extra_categories:[],product_images:structuredClone(gallery),product_attributes:[],product_colors:[],price_versions:[{id:"v1",status:"ACTIVE"}],product_prices:[{id:"price1",product_id:"p1",version_id:"v1"}]});
test("strict isolated configuration",()=>{
  assert.equal(settings.headers.Authorization,undefined);
  assert.throws(()=>legacySettings({LEGACY_SUPABASE_URL:"https://example.supabase.co",LEGACY_SUPABASE_READ_KEY:"a",LEGACY_SUPABASE_ANON_KEY:"b"}),/exactly one/);
  assert.throws(()=>legacySettings({LEGACY_SUPABASE_URL:"http://localhost:54321",LEGACY_SUPABASE_READ_KEY:"a"}),/HTTPS/);
});
test("allowlisted GET, paginated and empty tables",async()=>{
  assert.deepEqual(await readTable(settings,"products",fake([{offset:0,total:2,rows:[{id:"a"}]},{offset:1,total:2,rows:[{id:"b"}]}])),[{id:"a"},{id:"b"}]);
  assert.deepEqual(await readTable(settings,"product_colors",fake([{table:"product_colors",offset:0,total:0,rows:[]}])) ,[]);
  await assert.rejects(page(settings,"customers"),/Unsupported/);
  await assert.rejects(readTable(settings,"products",fake([{offset:0,total:1,rows:[],status:403}])),/HTTP 403/);
});
test("reject duplicate IDs and inconsistent counts",async()=>{
  await assert.rejects(readTable(settings,"products",fake([{offset:0,total:2,rows:[{id:"a"},{id:"a"}]}])),/Duplicate/);
  await assert.rejects(readTable(settings,"products",fake([{offset:0,total:2,rows:[{id:"a"}]},{offset:1,total:3,rows:[{id:"b"}]}])),/Changing/);
});
test("relationships and legacy barcode remain intact",()=>{
  const data=fixture();
  assert.equal(validateCatalogue(data).missing_barcode,1);
  assert.equal(data.products[0].sku,"00123");
  assert.equal(data.products[0].barcode,null);
  data.product_prices[0].version_id="unknown";
  assert.throws(()=>validateCatalogue(data),/Missing price version/);
});
test("admin-first images, deduplication and all references retained",()=>{
  const result=imageManifest(fixture());
  assert.equal(result.entries.length,3);
  assert.equal(result.entries[0].planned_path,"00123/00123_01.webp");
  assert.equal(result.entries[0].primary,true);
  assert.equal(result.entries[1].references.length,2);
  assert.equal(result.entries[2].source_url,"https://example.com/secondary.jpg");
  assert.equal(result.issues.length,0);
});
test("unsafe SKU and source URLs flagged, not rewritten",()=>{
  const data=fixture();data.products[0].sku="../unsafe";data.products[0].admin_image_urls=["http://example.com/invalid"];
  const result=imageManifest(data);
  assert.ok(result.issues.length>=2);
  assert.ok(result.entries.every(e=>e.planned_path===null));
});
