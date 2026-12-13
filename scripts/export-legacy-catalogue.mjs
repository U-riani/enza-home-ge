import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {parse} from "dotenv";
import {TABLES,legacySettings,page,readTable,validateCatalogue,imageManifest} from "./lib/legacy-catalogue.mjs";
async function main(){
  const args=process.argv.slice(2);
  const inspect=args.length===1&&args[0]==="--inspect";
  const label=args.length===1&&args[0].startsWith("--out=")?args[0].slice(6):"";
  if(!inspect&&!/^[a-z0-9][a-z0-9_-]{0,60}$/i.test(label))throw new Error("Use --inspect or --out=catalogue-01 (folder name only)");
  const settings=legacySettings(parse(await readFile(".env.legacy.local","utf8")));
  console.log("Legacy website:",new URL(settings.origin).hostname,"| GET only |",settings.keyType);
  console.log("Counts reflect credential visibility; compare with exact SQL counts in source dashboard.");
  if(inspect){
    let failed=false;
    for(const table of Object.keys(TABLES)){
      try{const {total}=await page(settings,table,0,1);console.log(table+": "+total);}
      catch(e){failed=true;console.error(e.message);}
    }
    if(failed)process.exitCode=1;
    return;
  }
  const data={};
  for(const table of Object.keys(TABLES)){
    data[table]=await readTable(settings,table);
    console.log(table+": "+data[table].length);
  }
  const summary=validateCatalogue(data), images=imageManifest(data);
  const root=resolve("legacy-exports"),dir=resolve(root,label);
  await mkdir(root,{recursive:true});
  await mkdir(dir); // never overwrite a previous export
  const hashes={};
  async function save(name,value){
    const json=JSON.stringify(value,null,2)+"\n";
    await writeFile(resolve(dir,name),json,{flag:"wx",mode:0o600});
    hashes[name]=createHash("sha256").update(json).digest("hex");
  }
  for(const table of Object.keys(TABLES))await save(table+".json",data[table]);
  await save("image-manifest.json",images);
  await save("migration-report.json",{format:1,exported_at:new Date().toISOString(),source_host:new URL(settings.origin).hostname,
    scope:"catalogue only; REST visible rows, not a transaction snapshot",summary,
    image_entries:images.entries.length,products_with_images:new Set(images.entries.map(e=>e.product_id)).size,image_issues:images.issues.length,
    sha256:{...hashes}});
  console.log("Saved:",dir);
  console.log(JSON.stringify({...summary,image_entries:images.entries.length,image_issues:images.issues.length},null,2));
  console.log("Export complete. No database writes, no images downloaded. Compare counts before migration.");
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
