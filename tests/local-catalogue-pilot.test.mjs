import test from "node:test";
import assert from "node:assert/strict";
import {databaseUrl,pilotPlan,insertRows} from "../scripts/lib/local-catalogue-pilot.mjs";
import {imageManifest} from "../scripts/lib/legacy-catalogue.mjs";
const data={products:[{id:"p1",sku:"001",slug:"p1"},{id:"p2",sku:"002",slug:"p2"}],product_categories:[{id:"c"}],price_versions:[{id:"v"}],product_images:[{id:"i1",product_id:"p1",url:"https://example.com/a.jpg",is_primary:true,sort_order:0},{id:"i2",product_id:"p2",url:"https://example.com/b.jpg",is_primary:true,sort_order:0},{id:"i3",product_id:"p2",url:"https://example.com/c.jpg",sort_order:1}],product_attributes:[],product_colors:[],product_extra_categories:[],product_prices:[{id:"price",product_id:"p2",version_id:"v"}]};
test("only full galleries imported; retain categories and version dependencies",()=>{
  const entries=imageManifest(data).entries;
  const plan=pilotPlan(data,entries,2);
  assert.deepEqual(plan.rows.products.map(p=>p.id),["p1"]);
  assert.equal(plan.images.length,1);
  assert.equal(plan.skipped_partial_products,1);
  assert.equal(plan.rows.product_prices.length,0);
  assert.equal(plan.rows.product_categories.length,1);
  assert.equal(plan.rows.price_versions.length,1);
  assert.throws(()=>pilotPlan(data,entries.slice(0,2),2),/does not match/);
});
test("refuse cloud PostgreSQL and unsafe options",()=>{
  assert.match(databaseUrl({}),/127.0.0.1:54322/);
  assert.throws(()=>databaseUrl({LOCAL_DATABASE_URL:"postgresql://postgres:secret@db.example.com:5432/postgres"}),/Only local/);
  assert.throws(()=>databaseUrl({LOCAL_DATABASE_URL:"postgresql://postgres:postgres@127.0.0.1:54322/postgres?options=bad"}),/Only local/);
});
test("parameterized insert omits generated fields and refuses unknown columns",async()=>{
  let inserted=false;
  const client={query:async(sql,params)=>{
    if(sql.startsWith("select column_name"))return {rows:[{column_name:"id",is_generated:"NEVER",is_identity:"NO"},{column_name:"effective_category_id",is_generated:"ALWAYS",is_identity:"NO"}]};
    assert.match(sql,/insert into public\."products" \("id"\)/);
    assert.doesNotMatch(sql,/effective_category_id/);
    assert.equal(JSON.parse(params[0])[0].id,"p1");
    inserted=true;return {rowCount:1};
  }};
  await insertRows(client,"products",[{id:"p1",effective_category_id:null}]);
  assert.equal(inserted,true);
  await assert.rejects(insertRows(client,"products",[{id:"p1",unknown:true}]),/Source columns/);
});
