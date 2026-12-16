import type {ErpItem} from "./components";
export const ERP_BROWSE_FIELDS=["all","name","erp_id","barcode","internal_code","secondary_barcode","master_product_id"] as const;
export const ERP_SOURCE_STATUSES=["present","absent","unverified","all"] as const;
export type ErpBrowseField=typeof ERP_BROWSE_FIELDS[number];
export type ErpSourceStatus=typeof ERP_SOURCE_STATUSES[number];
export type ErpBrowseResult={items:ErpItem[];total:number;page:number;page_size:number;captured_at:string|null;source_item_count:number|null};
export type ErpPhysicalStock={erp_id:string;source_present:boolean|null;captured_at:string|null;warehouses:{warehouse_id:string;name:string;sellable:boolean;quantity:number}[]};
export function parseErpBrowse(params:URLSearchParams){
  const query=(params.get("query")??"").trim(),field=params.get("field")??"all",status=params.get("status")??"present",rawPage=params.get("page")??"1";
  if(query.length>200||!ERP_BROWSE_FIELDS.some(v=>v===field)||!ERP_SOURCE_STATUSES.some(v=>v===status)||!/^[1-9][0-9]{0,5}$/.test(rawPage)||Number(rawPage)>100000)throw Error("INVALID_ERP_BROWSE");
  return {query,field:field as ErpBrowseField,status:status as ErpSourceStatus,page:Number(rawPage)};
}
export function canAddErpItem(item:ErpItem,selected:readonly string[]){
  return item.source_present===true&&selected.length<100&&!selected.includes(item.erp_id);
}
