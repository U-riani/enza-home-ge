// Pilot uploader: no product records are modified. Only local Storage writes.
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {parse} from "dotenv";
import {createClient} from "@supabase/supabase-js";
import {BUCKET,MAX_BYTES,localSettings,loadManifest,verifiedFile,uploadVerified,publicUrl} from "./lib/local-product-images.mjs";

async function main(){
  const [label,...args]=process.argv.slice(2);
  const limits=args.filter(a=>a.startsWith("--limit="));
  const apply=args.includes("--apply");
  const all=args.includes("--all");
  if(!label||!/^[a-z0-9][a-z0-9_-]{0,60}$/i.test(label)||args.some(a=>a!=="--apply"&&a!=="--all"&&!a.startsWith("--limit="))||limits.length>1||(all&&limits.length)||(!all&&!limits.length))
    throw new Error("Use <catalogue-01> --limit=20 [--apply] or --all [--apply]");
  const limit=all?Infinity:Number(limits[0].slice(8));
  if(!all&&(!Number.isSafeInteger(limit)||limit<1))throw new Error("Invalid limit");
  const settings=localSettings(parse(await readFile(".env.local","utf8")));
  const folder=join("legacy-exports",label);
  const {entries,digest}=await loadManifest(folder);
  const selected=entries.slice(0,limit),ready=[],failures=[];
  console.log("Target:",settings.origin,"| bucket:",BUCKET,"|",apply?"APPLY":"DRY RUN");
  // Verify the entire selected batch before making any storage writes.
  for(const entry of selected){
    try{const file=await verifiedFile(folder,entry,digest);ready.push({entry,digest:file.digest,size:file.bytes.length});}
    catch(e){failures.push({path:entry.planned_path,reason:e.code??e.message});}
  }
  console.log(JSON.stringify({selected:selected.length,verified:ready.length,failed:failures.length,bytes:ready.reduce((a,b)=>a+b.size,0)},null,2));
  if(failures.length){
    console.log(JSON.stringify(failures.slice(0,10),null,2));
    throw new Error("Incomplete or invalid batch; no storage writes");
  }
  if(!apply){console.log("Dry run only. No writes. Add --apply after reviewing.");return;}
  const client=createClient(settings.origin,settings.key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:bucket,error}=await client.storage.getBucket(BUCKET);
  if(error||!bucket?.public||Number(bucket.file_size_limit)!==MAX_BYTES||bucket.allowed_mime_types?.length!==1||bucket.allowed_mime_types[0]!=="image/webp")
    throw new Error("Local product-images bucket not ready; apply migration 0047 locally");
  const store=client.storage.from(BUCKET);
  let uploaded=0,reused=0;
  const verified=[];
  for(const item of ready){
    try{
      const file=await verifiedFile(folder,item.entry,digest);
      if(file.digest!==item.digest)throw new Error("File changed after validation");
      const status=await uploadVerified(store,file,settings.origin);
      if(status==="uploaded")uploaded++;else reused++;
      verified.push({path:file.path,sha256:file.digest});
    }catch(e){failures.push({path:item.entry.planned_path,reason:e.message});console.error("Failed:",item.entry.planned_path,e.message);}
    if((uploaded+reused+failures.length)%25===0)console.log("Uploaded:",uploaded,"Reused:",reused,"Failed:",failures.length);
  }
  const report={manifest_sha256:digest,bucket:BUCKET,target:settings.origin,selected:selected.length,uploaded,reused,failed:failures.length,complete:verified.length===entries.length,verified,failures};
  // Separate per-run report; never interfere with the downloader's receipts.
  const name="local-storage-report-"+Date.now()+".json";
  await writeFile(join(folder,name),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  console.log(JSON.stringify({selected:selected.length,uploaded,reused,failed:failures.length,complete:report.complete,report:name},null,2));
  if(verified.length)console.log("Example verified URL:",publicUrl(settings.origin,verified[0].path));
  if(failures.length)process.exitCode=1;
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
