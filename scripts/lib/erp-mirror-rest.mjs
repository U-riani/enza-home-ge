// Read-only transport: the only supported operations are GET requests against
// the known mirror tables. The source never receives local website credentials.
const PRODUCTS = ["product_id","master_product_id","barcode","internal_code","secondary_barcode","product_name"];
export const MIRROR_TABLES = Object.freeze({
  enza_products: PRODUCTS.join(","),
  enza_warehouses: "warehouse_id,warehouse_name",
  live_quantities: "product_id,warehouse_id,live_qty",
});
export function mirrorSettings(env) {
  const url = new URL(env.ERP_SUPABASE_URL ?? "");
  if (url.protocol !== "https:" || url.pathname !== "/" || url.username || url.password || url.search || url.hash)
    throw new Error("ERP_SUPABASE_URL must be the HTTPS origin of the company mirror");
  const key = (env.ERP_SUPABASE_READ_KEY || env.ERP_SUPABASE_ANON_KEY || env.ERP_SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!key || /\s/.test(key)) throw new Error("Set a company mirror API key in .env.erp.local");
  const headers = {apikey:key,Accept:"application/json",Prefer:"count=exact"};
  // New publishable/secret keys are not JWTs; let the API gateway authenticate
  // them via apikey. Legacy anon/service-role JWTs also need Authorization.
  if (key.split(".").length === 3) headers.Authorization = "Bearer " + key;
  return {origin:url.origin,headers};
}
export async function readPage(settings,table,{offset=0,limit=500,order}={},request=fetch) {
  if (!Object.hasOwn(MIRROR_TABLES,table)) throw new Error("Unknown mirror table");
  const url = new URL("/rest/v1/"+table,settings.origin);
  url.searchParams.set("select",MIRROR_TABLES[table]);
  url.searchParams.set("offset",String(offset));
  url.searchParams.set("limit",String(limit));
  if (order) url.searchParams.set("order",order);
  let response;
  try {
    response = await request(url,{method:"GET",headers:settings.headers,redirect:"error",signal:AbortSignal.timeout(60000)});
  } catch {
    throw new Error("Mirror request failed for "+table+"; check URL, TLS and network");
  }
  if (!response.ok) throw new Error("Mirror read failed for "+table+" (HTTP "+response.status+"). Check table exposure, permissions and selected columns.");
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("Unexpected mirror response");
  const range = response.headers.get("content-range") ?? "";
  const total = Number(range.match(/\/(\d+)$/)?.[1] ?? NaN);
  if (!Number.isSafeInteger(total)||total<0) throw new Error("Exact row count unavailable for "+table);
  return {rows,total};
}
export async function exportProducts(settings,request=fetch) {
  const result=[], ids=new Set();
  let expected;
  for (;;) {
    const {rows,total} = await readPage(settings,"enza_products",{offset:result.length,limit:500,order:"product_id.asc"},request);
    if (expected===undefined) expected=total;
    if (total!==expected) throw new Error("Mirror row count changed during export; retry after synchronization");
    if (expected===0) throw new Error("No readable ERP products; check permissions and source data");
    if (!rows.length || result.length+rows.length>expected) throw new Error("Incomplete or inconsistent mirror pagination");
    for (const row of rows) {
      if (!row || PRODUCTS.some(field=>!Object.hasOwn(row,field))) throw new Error("Missing expected mirror product field");
      if (typeof row.product_id!=="string"||!row.product_id.trim()||ids.has(row.product_id.trim()))
        throw new Error("Missing or duplicate product_id; inspect source before importing");
      if (typeof row.product_name!=="string"||!row.product_name.trim()) throw new Error("Missing product_name");
      if (PRODUCTS.filter(k=>k!=="product_id"&&k!=="product_name").some(k=>row[k]!=null&&typeof row[k]!=="string"))
        throw new Error("Mirror identifiers must be text; preserve leading zeros");
      ids.add(row.product_id.trim());
      result.push(Object.fromEntries(PRODUCTS.map(k=>[k,row[k]])));
    }
    if (result.length===expected) return result;
  }
}
export function productSummary(rows) {
  const groups = field => {
    const map=new Map();
    for (const r of rows) {const key=r[field]?.trim();if(key)map.set(key,(map.get(key)??0)+1);}
    return {populated:rows.filter(r=>r[field]?.trim()).length,distinct:map.size,multiple_rows:[...map.values()].filter(n=>n>1).length};
  };
  return {products:rows.length,barcode:groups("barcode"),internal_code:groups("internal_code"),secondary_barcode:groups("secondary_barcode"),master_product_id:groups("master_product_id")};
}
