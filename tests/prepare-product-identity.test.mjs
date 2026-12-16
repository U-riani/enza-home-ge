import test from "node:test";
import assert from "node:assert/strict";
import {parseArgs,summarizePlan,runTransition} from "../scripts/prepare-product-identity.mjs";
const rows=[{product_id:"a",legacy_sku:"0001",barcode:null,status:"eligible_barcode_backfill"},{product_id:"b",legacy_sku:"0002",barcode:"old",status:"existing_barcode_conflict"}];
test("default plan only; apply requires full reviewed token",()=>{
  assert.deepEqual(parseArgs([]),{apply:false});
  assert.throws(()=>parseArgs(["--apply"]));
  assert.throws(()=>parseArgs(["--apply","--plan=bad"]));
  assert.equal(parseArgs(["--apply","--plan="+"a".repeat(64)]).apply,true);
});
test("stable fingerprint and exact leading zeros",()=>{
  const a=summarizePlan(rows);
  assert.equal(a.eligible,1);
  assert.equal(a.plan,summarizePlan([...rows].reverse()).plan);
  assert.notEqual(a.plan,summarizePlan([{...rows[0],legacy_sku:"1"},rows[1]]).plan);
  assert.throws(()=>summarizePlan([]));
});
function mock(n=1){
  const calls=[];return {calls,async query(sql){calls.push(sql);
    if(sql.includes("count(*)::int"))return {rows:[{n:2}]};
    if(sql.startsWith("SELECT *"))return {rows};
    if(sql.startsWith("WITH changed"))return {rowCount:n};
    return {};
  }};
}
test("plan does not write; reviewed matching plan applies",async()=>{
  const a=mock();await runTransition(a,{apply:false},()=>{});assert.equal(a.calls.at(-1),"ROLLBACK");assert.ok(!a.calls.some(s=>s.startsWith("WITH changed")));
  const b=mock();await runTransition(b,{apply:true,token:summarizePlan(rows).plan},()=>{});assert.equal(b.calls.at(-1),"COMMIT");
});
test("changed token or incorrect row count rolls back",async()=>{
  const a=mock();await assert.rejects(runTransition(a,{apply:true,token:"a".repeat(64)},()=>{}));assert.equal(a.calls.at(-1),"ROLLBACK");assert.ok(!a.calls.some(s=>s.startsWith("WITH changed")));
  const b=mock(0);await assert.rejects(runTransition(b,{apply:true,token:summarizePlan(rows).plan},()=>{}));assert.equal(b.calls.at(-1),"ROLLBACK");
});
