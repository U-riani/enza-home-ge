// Catalogue-only source reader. No write methods and no auth/customer/order tables.
export const TABLES=Object.freeze({
  product_categories:"id.asc",
  products:"id.asc",
  product_extra_categories:"product_id.asc,category_id.asc",
  product_images:"id.asc",
  product_attributes:"id.asc",
  product_colors:"id.asc",
  price_versions:"id.asc",
  product_prices:"id.asc",
});
export function legacySettings(env) {
  const url=new URL(env.LEGACY_SUPABASE_URL??"");
  if(url.protocol!=="https:"||url.pathname!=="/"||url.username||url.password||url.search||url.hash)
    throw new Error("Use the HTTPS origin of the existing website Supabase project");
  const keys=["LEGACY_SUPABASE_READ_KEY","LEGACY_SUPABASE_ANON_KEY","LEGACY_SUPABASE_SERVICE_ROLE_KEY"].filter(k=>env[k]?.trim());
  if(keys.length!==1)throw new Error("Configure exactly one legacy read credential");
  const key=env[keys[0]].trim();
  if(/\s/.test(key))throw new Error("Invalid legacy credential");
  const headers={apikey:key,Accept:"application/json",Prefer:"count=exact","Accept-Profile":"public"};
  if(key.split(".").length===3)headers.Authorization="Bearer "+key;
  return {origin:url.origin,headers,keyType:keys[0]};
}
export async function page(settings,table,offset=0,limit=500,request=fetch){
  if(!Object.hasOwn(TABLES,table))throw new Error("Unsupported legacy table");
  const url=new URL("/rest/v1/"+table,settings.origin);
  url.searchParams.set("select","*");
  url.searchParams.set("order",TABLES[table]);
  url.searchParams.set("offset",String(offset));
  url.searchParams.set("limit",String(limit));
  let response;
  try{response=await request(url,{method:"GET",headers:settings.headers,redirect:"error",signal:AbortSignal.timeout(60000)});}
  catch{throw new Error("Connection failed for "+table);}
  if(!response.ok)throw new Error(table+": HTTP "+response.status+" (check project, table exposure and read permissions)");
  const total=Number((response.headers.get("content-range")??"").match(/\/(\d+)$/)?.[1]??NaN);
  const rows=await response.json();
  if(!Number.isSafeInteger(total)||total<0||!Array.isArray(rows))throw new Error("Missing count or invalid response for "+table);
  return {rows,total};
}
export async function readTable(settings,table,request=fetch){
  const rows=[], seen=new Set();
  let expected;
  for(;;){
    const result=await page(settings,table,rows.length,500,request);
    expected??=result.total;
    if(result.total!==expected||rows.length+result.rows.length>expected)throw new Error("Changing source count: "+table);
    if(!result.rows.length&&rows.length!==expected)throw new Error("Incomplete source page: "+table);
    for(const r of result.rows){
      const key=table==="product_extra_categories"?[r?.product_id,r?.category_id]:[r?.id];
      if(key.some(k=>typeof k!=="string"||!k.trim()))throw new Error("Missing primary key: "+table);
      const id=JSON.stringify(key);
      if(seen.has(id))throw new Error("Duplicate primary key: "+table);
      seen.add(id);rows.push(r);
    }
    if(rows.length===expected)return rows;
  }
}
export function validateCatalogue(data){
  const products=new Map(data.products.map(p=>[p.id,p]));
  const categories=new Set(data.product_categories.map(c=>c.id));
  const versions=new Set(data.price_versions.map(v=>v.id));
  if(!products.size||!categories.size)throw new Error("Empty catalogue; verify source and read access");
  const skus=new Set(),slugs=new Set();
  for(const p of products.values()){
    if(typeof p.sku!=="string"||!p.sku.trim()||skus.has(p.sku)||typeof p.slug!=="string"||!p.slug.trim()||slugs.has(p.slug))throw new Error("Missing or duplicate SKU/slug");
    skus.add(p.sku);slugs.add(p.slug);
    for(const field of ["category_id","admin_category_id","effective_category_id"])if(p[field]!=null&&!categories.has(p[field]))throw new Error("Missing product category: "+field);
  }
  for(const c of data.product_categories)if(c.parent_id!=null&&!categories.has(c.parent_id))throw new Error("Missing parent category");
  for(const table of ["product_extra_categories","product_images","product_attributes","product_colors","product_prices"])
    for(const r of data[table]){
      if(!products.has(r.product_id))throw new Error("Missing product reference: "+table);
      if(table==="product_extra_categories"&&!categories.has(r.category_id))throw new Error("Missing extra category");
      if(table==="product_prices"&&!versions.has(r.version_id))throw new Error("Missing price version");
    }
  return {
    counts:Object.fromEntries(Object.keys(TABLES).map(t=>[t,data[t].length])),
    visible_active:data.products.filter(p=>p.is_visible&&p.is_active).length,
    hidden:data.products.filter(p=>!p.is_visible).length,
    missing_barcode:data.products.filter(p=>!p.barcode?.trim()).length,
    sku_barcode_conflicts:data.products.filter(p=>p.barcode?.trim()&&p.barcode!==p.sku).length,
    active_price_versions:data.price_versions.filter(v=>v.status==="ACTIVE").length,
  };
}
const validSku=s=>/^[A-Za-z0-9][A-Za-z0-9_-]{0,100}$/.test(s)&&!/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(s);
export function imageManifest(data){
  const byProduct=new Map();
  for(const image of data.product_images){
    if(!byProduct.has(image.product_id))byProduct.set(image.product_id,[]);
    byProduct.get(image.product_id).push(image);
  }
  const lowerCounts=new Map();
  for(const p of data.products)lowerCounts.set(p.sku.toLowerCase(),(lowerCounts.get(p.sku.toLowerCase())??0)+1);
  const entries=[],issues=[];
  for(const p of data.products){
    const safe=validSku(p.sku)&&lowerCounts.get(p.sku.toLowerCase())===1;
    if(!safe)issues.push({product_id:p.id,sku:p.sku,reason:"SKU requires safe unique storage identifier"});
    const images=new Map();
    const add=(url,reference)=>{
      if(typeof url!=="string"||!url)return;
      if(!images.has(url))images.set(url,[]);
      images.get(url).push(reference);
    };
    const admin=Array.isArray(p.admin_image_urls)&&p.admin_image_urls.length?p.admin_image_urls:(p.admin_image_url?[p.admin_image_url]:[]);
    admin.forEach((url,index)=>add(url,{kind:"admin",index}));
    const gallery=(byProduct.get(p.id)??[]).sort((a,b)=>Number(Boolean(b.is_primary))-Number(Boolean(a.is_primary))||(a.sort_order??0)-(b.sort_order??0)||a.id.localeCompare(b.id));
    for(const image of gallery)add(image.url,{kind:"catalogue",image_id:image.id,sort_order:image.sort_order,is_primary:image.is_primary});
    let position=0;
    for(const [url,references] of images){
      position++;
      let valid=false;
      try{const u=new URL(url);valid=u.protocol==="https:"&&!u.username&&!u.password;}catch{}
      if(!valid)issues.push({product_id:p.id,sku:p.sku,reason:"Invalid source image URL",position});
      entries.push({product_id:p.id,sku:p.sku,source_url:url,position,primary:position===1,
        planned_path:safe&&valid?p.sku+"/"+p.sku+"_"+String(position).padStart(2,"0")+".webp":null,references});
    }
  }
  return {entries,issues};
}
