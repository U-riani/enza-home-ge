import {storageImageUrl} from "./product-image-storage";
export type GalleryPreference={product_id:string;ordered_paths:string[];hidden_paths:string[]};
export type GalleryItem={path:string;kind:"native"|"migrated";hidden:boolean;object_id:string|null;object_version:string|null};
export type GallerySnapshot={product_id:string;sku:string;revision:string|null;admin_urls:string[];source_gallery:unknown[];items:GalleryItem[]};
export type GalleryDraft={ordered:string[];hidden:string[];detach:string[]};
export function galleryDraft(snapshot:GallerySnapshot):GalleryDraft{
  return {ordered:snapshot.items.filter(i=>!i.hidden).map(i=>i.path),hidden:snapshot.items.filter(i=>i.hidden).map(i=>i.path),detach:[]};
}
export function moveGalleryPath(paths:readonly string[],index:number,target:number):string[]{
  const next=[...paths];
  if(index<0||index>=next.length||target<0||target>=next.length)return next;
  next.splice(target,0,...next.splice(index,1));return next;
}
export function removeGalleryPath(draft:GalleryDraft,item:GalleryItem):GalleryDraft{
  if(!draft.ordered.includes(item.path))return draft;
  return {...draft,ordered:draft.ordered.filter(p=>p!==item.path),
    hidden:item.kind==="migrated"?[...draft.hidden,item.path]:draft.hidden,
    detach:item.kind==="native"?[...draft.detach,item.path]:draft.detach};
}
export function restoreGalleryPath(draft:GalleryDraft,path:string):GalleryDraft{
  if(!draft.hidden.includes(path)&&!draft.detach.includes(path))return draft;
  return {ordered:[...draft.ordered,path],hidden:draft.hidden.filter(p=>p!==path),detach:draft.detach.filter(p=>p!==path)};
}
/** Preferences affect only URLs already present in the resolved gallery.
 * Never resurrect a detached image or generate a new reference from a preference.
 * Unlisted images are preserved in their existing order. */
export function applyGalleryPreference(urls:readonly string[],pref:GalleryPreference|undefined,origin:string|undefined):string[]{
  if(!pref)return [...new Set(urls)];
  const resolve=(p:string)=>storageImageUrl(origin,p);
  const hidden=new Set(pref.hidden_paths.map(resolve).filter(Boolean));
  const remaining=[...new Set(urls)].filter(u=>!hidden.has(u));
  const present=new Set(remaining);
  const first=pref.ordered_paths.map(resolve).filter((u):u is string=>u!==null&&present.has(u));
  return [...new Set([...first,...remaining])];
}
