import test from "node:test";
import assert from "node:assert/strict";
import {auditIdentifiers,readLocalAudit} from "../scripts/audit-product-identifiers.mjs";
const p=(id,sku,barcode=null,apex_product_code=null)=>({id,sku,barcode,apex_product_code});
const e=(product_id,barcode,internal_code=null,secondary_barcode=null)=>({product_id,barcode,internal_code,secondary_barcode});
test("exact text matching separates barcode and Artic, including leading zeros",()=>{
  const r=auditIdentifiers([p("1","0001"),p("2","ART"),p("3","X"),p("4","1")],[e("a","0001","ART"),e("b","X","X")]);
  assert.deepEqual(r.summary.sku_matches_erp,{barcode_only:1,artic_only:1,both:1,neither:1});
  assert.equal(r.summary.artic_candidates.unique_erp_barcode_with_artic,2);
  assert.equal(r.examples.unmatched[0].sku,"1");
});
test("flags existing values, cross-product collisions and whitespace without normalizing",()=>{
  const r=auditIdentifiers([p("1","0001","OTHER"),p("2","0002","0001"),p("3"," 0001 ",null),p("4","0004","")],[e("a","0001","A")]);
  assert.equal(r.summary.proposed_barcode.owned_by_other_product,1);
  assert.equal(r.summary.proposed_barcode.legacy_value_conflict,3);
  assert.equal(r.summary.proposed_barcode.trim_collision,2);
  assert.equal(r.summary.proposed_barcode.rows_requiring_review,4);
  assert.equal(r.summary.existing_barcode.blank,1);
});
test("duplicate barcode candidates and historical ERP links are not automatically selected",()=>{
  const r=auditIdentifiers([p("1","0001",null,"a"),p("2","0002",null,"gone"),p("3","0003",null,"b")],[e("a","0001","A","G"),e("b","0001","B","G")]);
  assert.equal(r.summary.erp_source.duplicate_barcode_groups,1);
  assert.equal(r.summary.erp_source.shared_grouping_codes,1);
  assert.equal(r.summary.artic_candidates.ambiguous_erp_barcode,1);
  assert.deepEqual(r.summary.erp_link,{missing:0,not_in_source:1,matches_sku_barcode:1,does_not_match_sku_barcode:1});
});
test("empty sources fail rather than report an apparently clean audit",()=>{
  assert.throws(()=>auditIdentifiers([], [e("a","1")]));
  assert.throws(()=>auditIdentifiers([p("1","1")],[]));
});
test("database inspection uses read-only transaction and rolls back on success and failure",async()=>{
  for(const fail of [false,true]){
    const calls=[];const client={async query(sql){calls.push(sql);
      if(sql.includes("FROM public.products"))return {rows:[p("1","1")]};
      if(sql.includes("FROM public.enza_products")){if(fail)throw Error("unavailable");return {rows:[e("a","1")]};}
      return {rows:[]};
    }};
    if(fail)await assert.rejects(readLocalAudit(client));else await readLocalAudit(client);
    assert.equal(calls[0],"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    assert.equal(calls.at(-1),"ROLLBACK");
    assert.ok(calls.every(s=>/^(BEGIN|SELECT|ROLLBACK)/.test(s)));
  }
});
