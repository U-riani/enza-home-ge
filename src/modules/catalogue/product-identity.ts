export const PRODUCT_CODE_FIELDS=["barcode","artic","grouping_code"] as const;
export type ProductCodes=Record<typeof PRODUCT_CODE_FIELDS[number],string|null>;
export type ProductIdentity=ProductCodes&{product_id:string};
export function isProductId(value:unknown):value is string{
  return typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
export function isBusinessCode(value:unknown):value is string{
  return typeof value==="string"&&value.length>=1&&value.length<=200&&value===value.trim();
}
export function parseProductCodes(value:unknown,{expected=false}={}):ProductCodes{
  if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==3)throw Error("INVALID_PRODUCT_IDENTITY");
  const row=value as Record<string,unknown>;
  for(const key of PRODUCT_CODE_FIELDS){
    if(!Object.hasOwn(row,key)||(row[key]!==null&&!(expected?typeof row[key]==="string":isBusinessCode(row[key]))))throw Error("INVALID_PRODUCT_IDENTITY");
  }
  return {barcode:row.barcode as string|null,artic:row.artic as string|null,grouping_code:row.grouping_code as string|null};
}
