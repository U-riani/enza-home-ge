import type { MasterRow } from "./productMaster";
import { isBusinessCode } from "@/modules/catalogue/product-identity";
import { isSampleIdentifier } from "./sample-row";

export type ImportComponent = { barcode: string; required_quantity: number };
export type GroupedMasterRow = MasterRow & { components: ImportComponent[] };
export type CompositionPlanItem = {
  barcode: string; artic: string | null;
  product_id: string | null;
  before: {revision:number;components:{erp_id:string;barcode:string|null;name:string;required_quantity:number}[]} | null;
  components: {erp_id:string;barcode:string;name:string;required_quantity:number;internal_code:string|null;artic_mismatch:boolean}[];
  changed: boolean;
};

// One sellable variant per commercial barcode. Shared Artic requires an explicit family. Multiple lines
// require the same explicit commercial barcode and individual ERP components.
// Never guess a name, price, quantity, barcode or which conflicting row wins.
const metadata = ["groupingCode","name","subtitle","description","brand","material","colour","category","subcategories","seoTitle","seoDescription","isVisible","isActive","nameEn","subtitleEn","descriptionEn","colourEn","collection","size","variantGroup","badge","badgeEn"] as const;
export function groupMasterRows(rows: MasterRow[]): GroupedMasterRow[] {
  const groups = new Map<string,GroupedMasterRow>();
  const byArtic = new Map<string,GroupedMasterRow>();
  const fail = (r:MasterRow,message:string):never => {throw new Error(`სტრიქონი ${r?.rowNumber ?? "?"}: ${message}`);};
  for(const r of rows){
    if(!r||typeof r!=="object"||!Number.isSafeInteger(r.rowNumber)||r.rowNumber<1||
      Object.hasOwn(r,"sku")||Object.hasOwn(r,"apexProductCode")||Object.hasOwn(r,"components"))
      fail(r,"არასწორი სტრიქონი ან ძველი შაბლონი.");
    const barcode=r.barcode;
    if(!isBusinessCode(barcode)||barcode.length>60||isSampleIdentifier(barcode)||/^EXAMPLE-/i.test(barcode))
      throw new Error(`სტრიქონი ${r.rowNumber}: არასწორი პროდუქტის შტრიხკოდი.`);
    if(r.variantGroup!=null&&(!isBusinessCode(r.variantGroup)||r.variantGroup.length<2||r.variantGroup.length>80||/^EXAMPLE-/i.test(r.variantGroup)))fail(r,"არასწორი ვარიანტის ჯგუფი.");
    if([r.artic,r.groupingCode].some(v=>v!=null&&!isBusinessCode(v)))fail(r,"არასწორი არტიკული ან დაჯგუფების კოდი.");
    const artic=r.artic ?? null;
    const hasComponent=r.componentBarcode!=null || r.componentQuantity!=null;
    let component:ImportComponent|undefined;
    if(hasComponent){
      const code=r.componentBarcode, quantity=r.componentQuantity;
      if(!isBusinessCode(code)||isSampleIdentifier(code)||/^EXAMPLE-/i.test(code)||code===barcode||
        typeof quantity!=="string"||!/^[1-9][0-9]{0,4}$/.test(quantity)||Number(quantity)>10000)
        throw new Error(`სტრიქონი ${r.rowNumber}: შემადგენლობისთვის მიუთითეთ განსხვავებული ERP კომპონენტის შტრიხკოდი და მთელი რაოდენობა (1–10000).`);
      if(r.isVisible===true)fail(r,"შემადგენლობის იმპორტით გამოქვეყნება დაუშვებელია.");
      component={barcode:code,required_quantity:Number(quantity)};
    }
    const existing=groups.get(barcode);
    if(!existing){
      const {componentBarcode:_c,componentQuantity:_q,...product}=r;
      groups.set(barcode,{...product,components:component?[component]:[]});
      continue;
    }
    if(!component||!existing.components.length||(existing.artic??null)!==artic)
      throw new Error(`სტრიქონი ${r.rowNumber}: განმეორებული შტრიხკოდი — მხოლოდ ერთი შემადგენლობის კომპონენტების სტრიქონებზეა დაშვებული.`);
    if(existing.components.some(c=>c.barcode===component!.barcode)||existing.components.length>=100)
      fail(r,"განმეორებული კომპონენტი ან 100-ზე მეტი კომპონენტი.");
    for(const key of metadata){
      const next=r[key], current=existing[key];
      if(next==null)continue;
      if(current!=null&&JSON.stringify(current)!==JSON.stringify(next))
        fail(r,`პროდუქტის მონაცემები განსხვავდება: ${key}. შეავსეთ მხოლოდ პირველ სტრიქონზე ან მიუთითეთ იდენტური მნიშვნელობა.`);
      // Fields share their original runtime types; no coercion or overwrite.
      Object.assign(existing,{[key]:next});
    }
    existing.components.push(component);
  }
  for(const product of groups.values()){
    if(product.artic){
      const other=byArtic.get(product.artic);
      if(other&&(!product.variantGroup||other.variantGroup!==product.variantGroup))fail(product,`არტიკული ${product.artic}: სხვადასხვა ვარიანტისთვის მიუთითეთ ერთი საერთო ვარიანტის ჯგუფი.`);
      byArtic.set(product.artic,product);
    }
    for(const component of product.components){
      if(groups.has(component.barcode))fail(product,"ERP კომპონენტი იმავე ფაილში ცალკე პროდუქტადაც არის მითითებული.");
    }
  }
  return [...groups.values()];
}
