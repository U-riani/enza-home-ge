export const LIBRARY_STATUSES=["all","assigned","ready","unmatched","invalid"] as const;
export type LibraryStatus=(typeof LIBRARY_STATUSES)[number];
export type LibraryRow={path:string;object_id:string;updated_at:string|null;sku:string;position:number|null;product_id:string|null;product_name:string|null;status:Exclude<LibraryStatus,"all">;bytes:number|null};
export type LibraryResult={total:number;page:number;counts:Record<LibraryStatus,number>;rows:LibraryRow[]};
export function libraryFilter(search:string,status:string,page:string|null){
  const q=search.trim();
  const n=page===null?1:Number(page);
  if(q.length>120||!(LIBRARY_STATUSES as readonly string[]).includes(status)||!Number.isSafeInteger(n)||n<1||n>100000)return null;
  return {p_search:q,p_status:status as LibraryStatus,p_page:n};
}
export function assignmentSelection(rows:readonly LibraryRow[],selected:readonly string[]){
  const paths=new Set(selected);
  return rows.filter(r=>r.status==="ready"&&r.product_id&&paths.has(r.path)).map(({path,object_id,updated_at,product_id})=>({path,object_id,updated_at,product_id}));
}
export function validAssignment(value:unknown):boolean{
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(!Array.isArray(value)||value.length<1||value.length>48)return false;
  const paths=new Set();
  for(const r of value){
    if(!r||typeof r.path!=="string"||r.path.length>220||paths.has(r.path)||
      typeof r.object_id!=="string"||!uuid.test(r.object_id)||typeof r.product_id!=="string"||!uuid.test(r.product_id)||
      !(r.updated_at===null||(typeof r.updated_at==="string"&&r.updated_at.length<=64&&Number.isFinite(Date.parse(r.updated_at)))))return false;
    paths.add(r.path);
  }
  return true;
}
