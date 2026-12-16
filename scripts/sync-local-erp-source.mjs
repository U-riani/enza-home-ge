// Development-only copy of the hosted ENZA ERP source tables. No remote writes.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

export const HOST = 'oewhykebzkeilkvlifhi.supabase.co';
const WAREHOUSES = ['1610050100','1610050200','1610050300','1610050400','1610051100','1611050000','1612050000','1612050100','1612050200','1612050300','1612050400','1610888600'];
export const TABLES = Object.freeze([
  { name:'enza_products', keys:['product_id'], fields:'product_id master_product_id producer_id producer_name barcode internal_code secondary_barcode product_name product_name_en product_name_ge category_id category_name brand_id brand_name size color gender quality product_status vat net_weight gross_weight capacity pack_count package_count unit_name description annotation extra guarantee_days attributes updated_at'.split(' ') },
  { name:'enza_warehouses', keys:['warehouse_id'], fields:['warehouse_id','warehouse_name','updated_at'] },
  { name:'products_prices', keys:['product_id'], fields:['product_id','initial_price','sales_price','updated_at'] },
  { name:'live_quantities', keys:['product_id','warehouse_id'], fields:['product_id','warehouse_id','live_qty','updated_at'] },
]);
const own = (o,k) => Object.hasOwn(o,k);
const id = x => typeof x === 'string' && x.length > 0 && x === x.trim();
export function sourceSettings(env) {
  const u = new URL(env.ENZA_SOURCE_SUPABASE_URL || '');
  if (u.origin !== `https://${HOST}` || u.pathname !== '/' || u.search || u.hash || u.username || u.password) throw Error('Only the confirmed hosted ENZA project is allowed');
  const key = (env.ENZA_SOURCE_SUPABASE_KEY || '').trim();
  if (!key || /\s/.test(key)) throw Error('Set ENZA_SOURCE_SUPABASE_KEY or LEGACY_SUPABASE_SERVICE_ROLE_KEY in .env.legacy.local');
  const headers = { apikey:key, Accept:'application/json', Prefer:'count=exact' };
  if (key.split('.').length === 3) {
    let claims; try { claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')); } catch { throw Error('Invalid legacy API key format'); }
    if (claims.role !== 'service_role' || claims.ref !== HOST.split('.')[0]) throw Error('Expected a service_role key for the confirmed ENZA project');
    headers.Authorization = 'Bearer '+key;
  } else if (!key.startsWith('sb_secret_')) throw Error('Expected a server-only service_role or secret API key');
  return { origin:u.origin, headers };
}
// Reuse the legacy hosted project URL without granting the legacy exporter extra access.
export function legacySourceSettings(env) {
  const key = (env.ENZA_SOURCE_SUPABASE_KEY || '').trim();
  const legacyKey = (env.LEGACY_SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (key && legacyKey && key !== legacyKey) throw Error('Conflicting ERP service credentials in .env.legacy.local; configure one');
  return sourceSettings({
    ENZA_SOURCE_SUPABASE_URL: env.LEGACY_SUPABASE_URL,
    ENZA_SOURCE_SUPABASE_KEY: key || legacyKey,
  });
}
export function localSettings(env) {
  const u = new URL(env.LOCAL_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres');
  if (!['postgresql:','postgres:'].includes(u.protocol) || !['127.0.0.1','localhost'].includes(u.hostname) || u.port !== '54322' || u.pathname !== '/postgres' || u.username !== 'postgres' || u.search || u.hash || !u.password) throw Error('Only local Supabase postgres on port 54322 is allowed');
  return {host:u.hostname,port:54322,database:'postgres',user:'postgres',password:decodeURIComponent(u.password),ssl:false,connectionTimeoutMillis:10000,statement_timeout:120000};
}
export async function readTable(settings, spec, request=fetch) {
  const rows=[], pages=[], keys=new Set(); let expected;
  for (;;) {
    const url=new URL('/rest/v1/'+spec.name,settings.origin);
    url.searchParams.set('select',spec.fields.join(','));
    url.searchParams.set('order',spec.keys.map(k=>k+'.asc').join(','));
    url.searchParams.set('offset',String(rows.length));
    url.searchParams.set('limit','500');
    let res; try { res=await request(url,{method:'GET',headers:settings.headers,redirect:'error',signal:AbortSignal.timeout(60000)}); } catch { throw Error(`${spec.name}: hosted GET failed; check network/TLS`); }
    if (!res.ok) throw Error(`${spec.name}: hosted GET returned HTTP ${res.status}; verify key and grants`);
    const range=res.headers.get('content-range')||'';
    const total=Number(range.match(/\/(\d+)$/)?.[1]??NaN);
    if (!Number.isSafeInteger(total)||total<=0) throw Error(`${spec.name}: missing or empty exact count`);
    if (expected===undefined) expected=total;
    if (total!==expected) throw Error(`${spec.name}: source count changed during read`);
    // Keep raw JSON text for PostgreSQL, preserving precise numeric values.
    const raw=await res.text(); let data; try { data=JSON.parse(raw); } catch { throw Error(`${spec.name}: invalid JSON`); }
    if (!Array.isArray(data)||!data.length||data.length>500||rows.length+data.length>expected) throw Error(`${spec.name}: incomplete or invalid pagination`);
    const bounds=range.match(/^(\d+)-(\d+)\/(\d+)$/);
    if (!bounds||Number(bounds[1])!==rows.length||Number(bounds[2])!==rows.length+data.length-1) throw Error(`${spec.name}: unexpected response range`);
    for (const row of data) {
      if (!row||Array.isArray(row)||Object.keys(row).length!==spec.fields.length||spec.fields.some(k=>!own(row,k))||spec.keys.some(k=>!id(row[k]))||typeof row.updated_at!=='string'||!Number.isFinite(Date.parse(row.updated_at))) throw Error(`${spec.name}: invalid source row`);
      const key=JSON.stringify(spec.keys.map(k=>row[k]));
      if (keys.has(key)) throw Error(`${spec.name}: duplicate source key`);
      keys.add(key); rows.push(row);
    }
    pages.push(raw);
    if (rows.length===expected) break;
  }
  const hash=createHash('sha256'); for(const p of pages) hash.update(p).update('\n');
  return {spec,rows,pages,digest:hash.digest('hex')};
}
export function validateSnapshot(data) {
  const p=data.enza_products.rows,w=data.enza_warehouses.rows,pr=data.products_prices.rows,q=data.live_quantities.rows;
  const products=new Set(p.map(x=>x.product_id)), warehouses=new Set(w.map(x=>x.warehouse_id));
  if (!p.length||!q.length||!pr.length||!w.length) throw Error('Empty source dataset');
  if (p.some(x=>!id(x.producer_id)||!['D3AB9EECE8','71C1901FBA'].includes(x.producer_id)||!Array.isArray(x.attributes))) throw Error('Unexpected producer or attributes');
  if (w.length!==WAREHOUSES.length||WAREHOUSES.some(x=>!warehouses.has(x))||w.some(x=>typeof x.warehouse_name!=='string'||!x.warehouse_name.trim())) throw Error('Unexpected warehouse directory');
  if (pr.length!==p.length||pr.some(x=>!products.has(x.product_id))) throw Error('Product/price mismatch');
  if (q.some(x=>!products.has(x.product_id)||!warehouses.has(x.warehouse_id)||!(typeof x.live_qty==='number'||typeof x.live_qty==='string')||String(x.live_qty).trim()===''||!Number.isFinite(Number(x.live_qty))||!Number.isInteger(Number(x.live_qty))||Number(x.live_qty)<0||Number(x.live_qty)>2147483647)) throw Error('Invalid stock or orphan reference');
  return Object.fromEntries(TABLES.map(s=>[s.name,data[s.name].rows.length]));
}
export async function copyLocal(client,data,apply,log=console.log) {
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query('LOCK TABLE public.enza_products, public.enza_warehouses, public.products_prices, public.live_quantities IN ACCESS EXCLUSIVE MODE');
    // Refuse replacement if other tables depend on these source rows, including CASCADE FKs.
    const {rows:[guard]}=await client.query(`SELECT count(*)::int AS n FROM pg_constraint WHERE contype='f' AND confrelid IN ('public.enza_products'::regclass,'public.enza_warehouses'::regclass,'public.products_prices'::regclass,'public.live_quantities'::regclass) AND conrelid NOT IN ('public.enza_products'::regclass,'public.enza_warehouses'::regclass,'public.products_prices'::regclass,'public.live_quantities'::regclass)`);
    if(guard.n!==0) throw Error('Other tables reference ERP source rows; refusing replacement');
    // Explicit predicates preserve safeupdate. Delete child rows first; insert parents first.
    for(const spec of [...TABLES].reverse()) await client.query(`DELETE FROM public.${spec.name} WHERE ${spec.keys[0]} IS NOT NULL`);
    for(const spec of TABLES) {
      const {pages,rows}=data[spec.name]; const fields=spec.fields.map(x=>'"'+x+'"').join(','); let inserted=0;
      for(const raw of pages) {const result=await client.query(`INSERT INTO public.${spec.name} (${fields}) SELECT ${fields} FROM jsonb_populate_recordset(NULL::public.${spec.name},$1::jsonb)`,[raw]);inserted+=result.rowCount;}
      if(inserted!==rows.length) throw Error(`${spec.name}: inserted count mismatch`);
      const {rows:[check]}=await client.query(`SELECT count(*)::int AS n FROM public.${spec.name}`);
      if(check.n!==rows.length) throw Error(`${spec.name}: final count mismatch`);
      log(`${spec.name}: validated ${inserted} local rows`);
    }
    const {rows:[integrity]}=await client.query(`SELECT count(*) FILTER (WHERE p.product_id IS NULL OR w.warehouse_id IS NULL OR q.live_qty < 0 OR q.live_qty <> trunc(q.live_qty) OR q.live_qty > 2147483647 OR q.live_qty::text IN ('NaN','Infinity','-Infinity'))::int AS invalid FROM public.live_quantities q LEFT JOIN public.enza_products p USING(product_id) LEFT JOIN public.enza_warehouses w USING(warehouse_id)`);
    if(integrity.invalid!==0) throw Error('Local stock integrity failed');
    await client.query(apply?'COMMIT':'ROLLBACK');
    log(apply?'COMMITTED: four local ERP source tables refreshed.':'DRY RUN PASSED: all local changes rolled back.');
  } catch(e) {await client.query('ROLLBACK').catch(()=>{});throw e;}
}
async function main() {
  const args=process.argv.slice(2); if(args.length>1||args.some(a=>a!=='--apply')) throw Error('Usage: node scripts/sync-local-erp-source.mjs [--apply]');
  const {parse}=await import('dotenv'); const {default:pg}=await import('pg');
  const source=legacySourceSettings(parse(await readFile('.env.legacy.local','utf8')));
  const local=localSettings(parse(await readFile('.env.local','utf8')));
  console.log(`Source: ${HOST} | GET only | destination: local PostgreSQL ${local.host}:54322 | ${args.length?'APPLY':'DRY RUN'}`);
  const data={};
  for(const spec of TABLES){data[spec.name]=await readTable(source,spec);console.log(`${spec.name}: ${data[spec.name].rows.length} hosted rows`);}
  const counts=validateSnapshot(data);
  // A second complete read detects changes between passes. This is not a transactional remote snapshot.
  for(const spec of TABLES){const second=await readTable(source,spec);if(second.digest!==data[spec.name].digest)throw Error(`${spec.name}: source changed between reads; retry with ERP scheduler stopped`);}
  console.log('Two source reads matched:',counts);
  const client=new pg.Client(local);await client.connect();
  try{await copyLocal(client,data,args.includes('--apply'));}finally{await client.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
