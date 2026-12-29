import Link from "next/link";
export function ProductWorkspaceNav({view,canImport}:{view:"list"|"new"|"import"|"history";canImport:boolean}){
  const items=[{id:"list",label:"პროდუქტების სია",href:"/admin/products"},...(canImport?[{id:"new",label:"+ პროდუქტის დამატება",href:"/admin/products?view=new"},{id:"import",label:"Excel იმპორტი",href:"/admin/products?view=import"},{id:"history",label:"იმპორტის ისტორია",href:"/admin/products?view=history"}]:[])];
  return <nav className="ad-tabs" aria-label="პროდუქტების მართვა">{items.map(t=><Link key={t.id} href={t.href} className="ad-tab" aria-current={view===t.id?"page":undefined} data-active={view===t.id}>{t.label}</Link>)}</nav>;
}
