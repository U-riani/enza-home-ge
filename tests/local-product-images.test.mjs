import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {localSettings,plannedPath,loadManifest,verifiedFile,hash,uploadVerified,publicUrl} from "../scripts/lib/local-product-images.mjs";

const origin="http://127.0.0.1:54321";
const entry={sku:"00123",position:1,planned_path:"00123/00123_01.webp"};
const bytes=Buffer.from("RIFF0000WEBPtest");
const file={path:entry.planned_path,bytes,digest:hash(bytes)};
test("local-only target and exact SKU paths",()=>{
  assert.equal(localSettings({NEXT_PUBLIC_SUPABASE_URL:origin,SUPABASE_SERVICE_ROLE_KEY:"local-key"}).origin,origin);
  assert.throws(()=>localSettings({NEXT_PUBLIC_SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"key"}),/Only local/);
  assert.throws(()=>localSettings({NEXT_PUBLIC_SUPABASE_URL:origin+"/other",SUPABASE_SERVICE_ROLE_KEY:"key"}),/Only local/);
  assert.equal(plannedPath(entry),"00123/00123_01.webp");
  assert.throws(()=>plannedPath({...entry,sku:"../x"}),/Unsafe/);
  assert.throws(()=>plannedPath({...entry,planned_path:"../x"}),/Invalid/);
  assert.throws(()=>plannedPath({...entry,sku:"CON"}),/Unsafe/);
});
test("manifest and receipt hashes are required",async()=>{
  const folder=await mkdtemp(join(tmpdir(),"enza-media-"));
  try{
    const manifest=JSON.stringify({entries:[entry]});
    const digest=hash(manifest);
    await writeFile(join(folder,"image-manifest.json"),manifest);
    await writeFile(join(folder,"migration-report.json"),JSON.stringify({image_entries:1,sha256:{"image-manifest.json":digest}}));
    await mkdir(join(folder,"images","00123"),{recursive:true});
    await mkdir(join(folder,"image-receipts","00123"),{recursive:true});
    await writeFile(join(folder,"images",entry.planned_path),bytes);
    await writeFile(join(folder,"image-receipts","00123","00123_01.json"),JSON.stringify({manifest_sha256:digest,planned_path:entry.planned_path,webp_sha256:hash(bytes),webp_bytes:bytes.length}));
    assert.equal((await loadManifest(folder)).digest,digest);
    assert.equal((await verifiedFile(folder,entry,digest)).digest,hash(bytes));
    await writeFile(join(folder,"images",entry.planned_path),"bad");
    await assert.rejects(verifiedFile(folder,entry,digest),/receipt/);
    await writeFile(join(folder,"image-manifest.json"),"{}");
    await assert.rejects(loadManifest(folder),/verification/);
  }finally{await rm(folder,{recursive:true,force:true});}
});
test("upload only missing object and verify public bytes; retry skips upload",async()=>{
  let stored=null,calls=0;
  const store={upload:async(path,data,opts)=>{
    assert.equal(path,file.path);assert.equal(opts.upsert,false);assert.equal(opts.contentType,"image/webp");
    stored=data;calls++;return {error:null};
  }};
  const request=async(url,opts)=>{
    assert.equal(url,publicUrl(origin,file.path));
    assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");
    return stored?new Response(stored):new Response(null,{status:404});
  };
  assert.equal(await uploadVerified(store,file,origin,request),"uploaded");
  assert.equal(await uploadVerified(store,file,origin,request),"reused");
  assert.equal(calls,1);
});
test("conflicting remote bytes and failed upload never overwrite",async()=>{
  const store={upload:async()=>{throw new Error("Must not upload");}};
  await assert.rejects(uploadVerified(store,file,origin,async()=>new Response(Buffer.from("different"))),/differs/);
  await assert.rejects(uploadVerified({upload:async()=>({error:{message:"failed"}})},file,origin,async()=>new Response(null,{status:404})),/Upload failed/);
});
