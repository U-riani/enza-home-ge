/** Only known product-image paths are resolved; no arbitrary URL override. */
export type StorageImageLink = { product_id: string; source_url: string; storage_path: string };

export function storageImageUrl(origin: string | undefined, path: string): string | null {
  const m = /^([A-Za-z0-9][A-Za-z0-9_-]{0,100})\/([A-Za-z0-9][A-Za-z0-9_-]{0,100})_([0-9]{2,})\.webp$/.exec(path);
  if (!m || m[1] !== m[2] || !origin) return null;
  try {
    const u = new URL(origin);
    if (u.username || u.password || u.pathname !== "/" || u.search || u.hash) return null;
    if (u.protocol !== "https:" && !(u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname) && u.port === "54321")) return null;
    return u.origin + "/storage/v1/object/public/product-images/" + path;
  } catch { return null; }
}

export function storageImageIndex(rows: readonly StorageImageLink[]): Map<string, Map<string, string>> {
  const result = new Map<string, Map<string, string>>();
  for (const row of rows) {
    let links = result.get(row.product_id);
    if (!links) { links = new Map(); result.set(row.product_id, links); }
    links.set(row.source_url, row.storage_path);
  }
  return result;
}

/** Resolve AFTER merging the admin and brand galleries, preserving precedence. */
export function resolveProductImages(
  images: readonly string[],
  links: ReadonlyMap<string, string> | undefined,
  origin: string | undefined,
): string[] {
  return [...new Set(images.map(url => {
    const path = links?.get(url);
    return path ? storageImageUrl(origin, path) ?? url : url;
  }))];
}


export type ImagePreview = { sourceUrl: string; previewUrl: string; storagePath: string | null };
/** UI preview only: the source reference remains the value saved by the editor. */
export function imagePreview(sourceUrl: string, links: ReadonlyMap<string,string> | undefined, origin: string | undefined): ImagePreview {
  const path=links?.get(sourceUrl);
  const resolved=path?storageImageUrl(origin,path):null;
  return {sourceUrl,previewUrl:resolved??sourceUrl,storagePath:resolved&&path?path:null};
}


export type OwnedImage = {product_id:string;storage_path:string;position:number};
export function ownedImageIndex(rows:readonly OwnedImage[],origin:string|undefined):Map<string,ImagePreview[]>{
  const result=new Map<string,ImagePreview[]>();
  for(const row of [...rows].sort((a,b)=>a.position-b.position||a.storage_path.localeCompare(b.storage_path))){
    const url=storageImageUrl(origin,row.storage_path);
    if(!url)continue;
    const list=result.get(row.product_id)??[];
    list.push({sourceUrl:url,previewUrl:url,storagePath:row.storage_path});
    result.set(row.product_id,list);
  }
  return result;
}
export function appendOwnedImages(existing:readonly string[],owned:readonly ImagePreview[]|undefined):string[]{
  return [...new Set([...existing,...(owned??[]).map(i=>i.previewUrl)])];
}
