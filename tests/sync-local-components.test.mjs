import test from 'node:test';
import assert from 'node:assert/strict';
import {argumentsForSync,syncComponents} from '../scripts/sync-local-components.mjs';
const stamp='--captured-at=2026-12-16T12:26:50+04:00';
test('explicit timezone capture required; default rollback',()=>{
  assert.deepEqual(argumentsForSync([stamp]),{capturedAt:'2026-12-16T08:26:50.000Z',apply:false});
  assert.equal(argumentsForSync([stamp,'--apply']).apply,true);
  for(const args of [[],['--apply'],[stamp,stamp],[stamp,'--foo'],['--captured-at=2026-12-16T12:00:00']])assert.throws(()=>argumentsForSync(args));
});
function client({fail=false,wrong=false}={}){
  const calls=[];return {calls,async query(sql,args){calls.push([sql,args]);
    if(sql.includes('import_local_erp_source')){if(fail)throw Error('import rejected');return {rows:[{result:{items:2,stock_rows:3}}]};}
    if(sql.includes('AS items'))return {rows:[{items:2,sellable:wrong?5:6,stock:3}]};
    return {};
  }};
}
test('dry run rolls back and apply commits with parameterized capture',async()=>{
  for(const apply of [false,true]){const c=client();const a={...argumentsForSync([stamp]),apply};await syncComponents(c,a,()=>{});assert.equal(c.calls.at(-1)[0],apply?'COMMIT':'ROLLBACK');assert.deepEqual(c.calls[2][1],[a.capturedAt]);}
});
test('import or verification errors roll back',async()=>{
  for(const options of [{fail:true},{wrong:true}]){const c=client(options);await assert.rejects(syncComponents(c,argumentsForSync([stamp,'--apply']),()=>{}));assert.equal(c.calls.at(-1)[0],'ROLLBACK');}
});
