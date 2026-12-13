// Company Supabase mirror -> local JSON export. Never writes to either DB.
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve,dirname,relative,isAbsolute} from "node:path";
import {parse} from "dotenv";
import {mirrorSettings,readPage,exportProducts,productSummary,MIRROR_TABLES} from "./lib/erp-mirror-rest.mjs";
async function main() {
  const args=process.argv.slice(2);
  const inspect=args.length===1&&args[0]==="--inspect";
  const output=args.length===1&&args[0].startsWith("--out=")?args[0].slice(6):null;
  if(!inspect&&!output)throw new Error("Usage: node scripts/export-erp-products-rest.mjs --inspect OR --out=erp-local-exports/enza-products.json");
  // Read ONLY the separate file, not .env.local or inherited environment keys.
  const env=parse(await readFile(".env.erp.local","utf8"));
  const settings=mirrorSettings(env);
  console.log("Company mirror:",new URL(settings.origin).hostname,"| read-only GET");
  if(inspect) {
    let failed=false;
    for(const table of Object.keys(MIRROR_TABLES)){
      try {const {total}=await readPage(settings,table,{limit:1});console.log(table+": "+total+" readable rows");}
      catch(err){failed=true;console.error(err.message);}
    }
    if(failed)process.exitCode=1;
    return;
  }
  const root=resolve("erp-local-exports"), target=resolve(output), rel=relative(root,target);
  if(!rel||rel===".."||rel.startsWith(".."+(process.platform==="win32"?"\\":"/"))||isAbsolute(rel)||!target.toLowerCase().endsWith(".json"))
    throw new Error("Output must be a JSON file inside ignored erp-local-exports/");
  const rows=await exportProducts(settings);
  await mkdir(dirname(target),{recursive:true});
  await writeFile(target,JSON.stringify(rows,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log("Exported:",rows.length,"products");
  console.table(productSummary(rows));
  console.log("Saved:",relative(process.cwd(),target),"| no database writes");
  console.log("REST pages are not a transaction snapshot; export during a stable mirror interval.");
}
main().catch(err=>{console.error(err.message);process.exitCode=1;});
