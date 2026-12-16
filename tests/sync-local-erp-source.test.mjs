import test from 'node:test';
import assert from 'node:assert/strict';
import {HOST,TABLES,sourceSettings,legacySourceSettings,localSettings,readTable,validateSnapshot,copyLocal} from '../scripts/sync-local-erp-source.mjs';
const url=`https://${HOST}`;
const source=sourceSettings({ENZA_SOURCE_SUPABASE_URL:url,ENZA_SOURCE_SUPABASE_KEY:'sb_secret_test'});
const date='2026-12-16T08:00:00Z';
const spec=TABLES[1];
const row=(i)=>({warehouse_id:String(i).padStart(10,'0'),warehouse_name:'Warehouse',updated_at:date});
const response=(data,start,total)=>new Response(JSON.stringify(data),{headers:{'content-range':`${start}-${start+data.length-1}/${total}`}});
const mock=(responses)=>async(u,opts)=>{assert.equal(u.origin,url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(u.pathname,'/rest/v1/enza_warehouses');return responses.shift();};
test('source host, key role and ref are constrained',()=>{
  assert.throws(()=>sourceSettings({ENZA_SOURCE_SUPABASE_URL:'https://other.supabase.co',ENZA_SOURCE_SUPABASE_KEY:'sb_secret_test'}));
  const jwt=(role,ref)=>`x.${Buffer.from(JSON.stringify({role,ref})).toString('base64url')}.x`;
  assert.throws(()=>sourceSettings({ENZA_SOURCE_SUPABASE_URL:url,ENZA_SOURCE_SUPABASE_KEY:jwt('anon',HOST.split('.')[0])}));
  assert.throws(()=>sourceSettings({ENZA_SOURCE_SUPABASE_URL:url,ENZA_SOURCE_SUPABASE_KEY:jwt('service_role','wrong')}));
  assert.match(sourceSettings({ENZA_SOURCE_SUPABASE_URL:url,ENZA_SOURCE_SUPABASE_KEY:jwt('service_role',HOST.split('.')[0])}).headers.Authorization,/^Bearer /);
});
test('reuse legacy URL and explicit service credential, never fall back to anon',()=>{
  const env={LEGACY_SUPABASE_URL:url,LEGACY_SUPABASE_ANON_KEY:'anon-for-legacy-export'};
  assert.throws(()=>legacySourceSettings(env),/Set ENZA_SOURCE_SUPABASE_KEY/);
  assert.equal(legacySourceSettings({...env,ENZA_SOURCE_SUPABASE_KEY:'sb_secret_erp'}).headers.apikey,'sb_secret_erp');
  assert.equal(legacySourceSettings({LEGACY_SUPABASE_URL:url,LEGACY_SUPABASE_SERVICE_ROLE_KEY:'sb_secret_existing'}).headers.apikey,'sb_secret_existing');
  assert.throws(()=>legacySourceSettings({...env,ENZA_SOURCE_SUPABASE_KEY:'sb_secret_erp',LEGACY_SUPABASE_SERVICE_ROLE_KEY:'sb_secret_other'}),/Conflicting/);
});
test('local connection is strictly loopback',()=>{
  assert.equal(localSettings({}).port,54322);
  for(const bad of ['postgresql://postgres:pw@remote:54322/postgres','postgresql://postgres:pw@localhost:5432/postgres','postgresql://postgres:pw@localhost:54322/other','postgresql://postgres:pw@localhost:54322/postgres?host=remote']) assert.throws(()=>localSettings({LOCAL_DATABASE_URL:bad}));
});
test('read all pages with exact count and preserve identifier text',async()=>{
  const result=await readTable(source,spec,mock([response([row(1)],0,2),response([row(2)],1,2)]));
  assert.equal(result.rows.length,2);assert.equal(result.rows[0].warehouse_id,'0000000001');assert.equal(result.pages.length,2);
});
test('reject duplicate IDs, changed counts, bad range and HTTP errors',async()=>{
  await assert.rejects(readTable(source,spec,mock([response([row(1)],0,2),response([row(1)],1,2)])),/duplicate/);
  await assert.rejects(readTable(source,spec,mock([response([row(1)],0,2),response([row(2)],1,3)])),/count changed/);
  await assert.rejects(readTable(source,spec,mock([response([row(1)],1,1)])),/range/);
  await assert.rejects(readTable(source,spec,mock([new Response('',{status:401})])),/401/);
});
function fixture(){
  const warehouses=['1610050100','1610050200','1610050300','1610050400','1610051100','1611050000','1612050000','1612050100','1612050200','1612050300','1612050400','1610888600'].map(warehouse_id=>({warehouse_id,warehouse_name:'Name'}));
  const rows={enza_products:[{product_id:'0001',producer_id:'D3AB9EECE8',attributes:[]}],enza_warehouses:warehouses,products_prices:[{product_id:'0001'}],live_quantities:[{product_id:'0001',warehouse_id:warehouses[0].warehouse_id,live_qty:2}]};
  return Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,{rows:v,pages:[JSON.stringify(v)]}]));
}
test('validate warehouse, product-price and quantity integrity',()=>{
  const d=fixture();assert.equal(validateSnapshot(d).enza_warehouses,12);
  d.live_quantities.rows[0].live_qty=1.5;assert.throws(()=>validateSnapshot(d),/Invalid stock/);
  d.live_quantities.rows[0].live_qty=1;d.live_quantities.rows[0].product_id='missing';assert.throws(()=>validateSnapshot(d),/Invalid stock/);
});
function fakeClient(data,{foreign=0,fail=false}={}){const calls=[];return {calls,async query(sql,args){calls.push(sql);if(sql.includes('FROM pg_constraint'))return {rows:[{n:foreign}]};if(sql.startsWith('INSERT')){if(fail)throw Error('insert failed');return {rowCount:JSON.parse(args[0]).length};}if(sql.includes('AS invalid'))return {rows:[{invalid:0}]};if(sql.startsWith('SELECT count'))return {rows:[{n:data[sql.split('public.')[1]].rows.length}]};return {};}};}
test('dry run rolls back and apply commits; delete predicates and FK order',async()=>{
  const d=fixture(), c=fakeClient(d);await copyLocal(c,d,false,()=>{});
  assert.equal(c.calls.at(-1),'ROLLBACK');assert.equal(c.calls.filter(x=>x.startsWith('DELETE')).length,4);assert.ok(c.calls.filter(x=>x.startsWith('DELETE')).every(x=>x.includes(' WHERE ')));assert.match(c.calls.find(x=>x.startsWith('DELETE')),/live_quantities/);assert.match(c.calls.find(x=>x.startsWith('INSERT')),/enza_products/);
  const c2=fakeClient(d);await copyLocal(c2,d,true,()=>{});assert.equal(c2.calls.at(-1),'COMMIT');
});
test('external references and failed inserts roll back',async()=>{
  const d=fixture(), c=fakeClient(d,{foreign:1});await assert.rejects(copyLocal(c,d,true,()=>{}),/Other tables/);assert.equal(c.calls.at(-1),'ROLLBACK');assert.ok(!c.calls.some(x=>x.startsWith('DELETE')));
  const c2=fakeClient(d,{fail:true});await assert.rejects(copyLocal(c2,d,true,()=>{}),/insert failed/);assert.equal(c2.calls.at(-1),'ROLLBACK');
});
