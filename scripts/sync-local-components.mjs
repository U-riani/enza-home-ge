// Local development only. No hosted requests or manual snapshot files.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {localSettings} from './sync-local-erp-source.mjs';

export function argumentsForSync(args) {
  const stamps=args.filter(a=>a.startsWith('--captured-at='));
  if(stamps.length!==1||args.some(a=>a!=='--apply'&&!a.startsWith('--captured-at='))||args.length>2)
    throw Error('Usage: node scripts/sync-local-components.mjs --captured-at=ISO_TIMESTAMP [--apply]');
  const stamp=stamps[0].slice('--captured-at='.length);
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(stamp)||!Number.isFinite(Date.parse(stamp)))
    throw Error('Use a verified ERP capture timestamp with timezone, not current import time');
  return {capturedAt:new Date(stamp).toISOString(),apply:args.includes('--apply')};
}
export async function syncComponents(client,{capturedAt,apply},log=console.log) {
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout = '10s'");
    const {rows:[row]}=await client.query('SELECT public.import_local_erp_source($1::timestamptz) AS result',[capturedAt]);
    const r=row.result;
    const {rows:[checks]}=await client.query("SELECT (SELECT count(*)::int FROM public.erp_items WHERE source_present IS TRUE) AS items, (SELECT count(*)::int FROM public.erp_component_warehouses WHERE sellable) AS sellable, (SELECT count(*)::int FROM public.erp_component_inventory) AS stock");
    if(checks.items!==r.items||checks.stock!==r.stock_rows||checks.sellable!==6)throw Error('Component inventory verification failed');
    log('Component source validated:',r);
    log('Sellable warehouses:',checks.sellable);
    await client.query(apply?'COMMIT':'ROLLBACK');
    log(apply?'COMMITTED: local ERP component inventory refreshed.':'DRY RUN PASSED: component changes rolled back.');
    return r;
  } catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
}
async function main(){
  const args=argumentsForSync(process.argv.slice(2));
  const {parse}=await import('dotenv');const {default:pg}=await import('pg');
  const settings=localSettings(parse(await readFile('.env.local','utf8')));
  console.log('Local component sync | '+(args.apply?'APPLY':'DRY RUN')+' | verified source capture: '+args.capturedAt);
  const client=new pg.Client(settings);await client.connect();
  try{await syncComponents(client,args);}finally{await client.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
