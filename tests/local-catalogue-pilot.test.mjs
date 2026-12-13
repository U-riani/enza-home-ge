import test from "node:test";
import assert from "node:assert/strict";
import {databaseUrl,pilotPlan,insertRows,planSystemCategory,adoptSystemCategory,expansionPlan,pilotCoverage,IMPORT_ORDER} from "../scripts/lib/local-catalogue-pilot.mjs";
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

const seed={id:"local-other",slug:"other",parent_id:null,is_system:true,is_active:false,label_ka:"სხვა",label_en:"Other",sort_order:10};
const sourceOther={...seed,id:"legacy-other",is_active:true,sort_order:90};
test("adopt only the untouched migration 0040 system category",()=>{
  assert.equal(planSystemCategory([],[]),null);
  assert.deepEqual(planSystemCategory([seed],[sourceOther]),{localId:seed.id,source:sourceOther});
  assert.throws(()=>planSystemCategory([seed,{...seed,id:"other"}],[sourceOther]),/beyond/);
  assert.throws(()=>planSystemCategory([{...seed,label_en:"Changed"}],[sourceOther]),/beyond/);
  assert.throws(()=>planSystemCategory([seed],[]),/exactly one/);
  assert.throws(()=>planSystemCategory([seed],[{...sourceOther,is_system:false}]),/exactly one/);
});
test("adoption uses parameterized update, preserves source UUID and never deletes",async()=>{
  let updated=false;
  const client={query:async(sql,params)=>{
    if(sql.startsWith("select column_name"))return {rows:Object.keys(seed).map(column_name=>({column_name,is_generated:"NEVER",is_identity:"NO"}))};
    assert.match(sql,/^update public.product_categories/);
    assert.match(sql,/"id"=src\."id"/);
    assert.equal(JSON.parse(params[0]).id,sourceOther.id);
    assert.equal(params[1],seed.id);
    updated=true;
    return {rowCount:1};
  }};
  await adoptSystemCategory(client,planSystemCategory([seed],[sourceOther]));
  assert.equal(updated,true);
});

test("expansion inserts only new product-dependent rows, keeps existing edits",()=>{
  const source=structuredClone(data);
  source.product_categories=[{id:"c",slug:"chairs",parent_id:null,is_system:false}];
  source.price_versions=[{id:"v",status:"ACTIVE",restored_from:null}];
  const selected=pilotPlan(source,imageManifest(source).entries,3).rows;
  selected.product_image_storage_links=[{product_id:"p1"},{product_id:"p2"}];
  const local={products:[{...source.products[0],name_ka:"Local edit"}],product_categories:source.product_categories,
    price_versions:source.price_versions,product_image_storage_links:[{product_id:"p1"}]};
  const result=expansionPlan(source,selected,local);
  assert.equal(result.existing_products,1);
  assert.equal(result.new_products,1);
  assert.deepEqual(result.rows.products.map(r=>r.id),["p2"]);
  assert.deepEqual(result.rows.product_images.map(r=>r.product_id),["p2","p2"]);
  assert.equal(result.rows.product_prices.length,1);
  assert.equal(result.rows.product_categories.length,0);
  assert.equal(result.rows.price_versions.length,0);
  assert.throws(()=>expansionPlan(source,selected,{...local,price_versions:[{...source.price_versions[0],status:"SUPERSEDED"}]}),/differs/);
  assert.throws(()=>expansionPlan(source,selected,{...local,product_image_storage_links:[]}),/identity/);
  assert.throws(()=>expansionPlan(source,selected,{...local,products:[{...local.products[0],sku:"changed"}]}),/identity/);
  const repeated=expansionPlan(source,selected,{...local,products:source.products,product_image_storage_links:selected.product_image_storage_links});
  assert.ok(IMPORT_ORDER.every(table=>repeated.rows[table].length===0));
});
test("coverage distinguishes active prices and visible variants",()=>{
  const source=structuredClone(data);
  source.price_versions[0].status="ACTIVE";
  for(const p of source.products){p.is_visible=true;p.is_active=true;p.variant_group="family";}
  const coverage=pilotCoverage(pilotPlan(source,imageManifest(source).entries,3));
  assert.equal(coverage.active_priced_visible,1);
  assert.equal(coverage.visible_variant_groups_with_multiple_products,1);
  assert.equal(coverage.complete_gallery_images,3);
});
