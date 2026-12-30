import type { MasterRow, MasterField } from "./productMaster";
import { MasterFieldError } from "./master-import-errors";
import { isBusinessCode } from "@/modules/catalogue/product-identity";
import { isSampleIdentifier } from "./sample-row";

export type ImportComponent = { barcode: string; required_quantity: number };
export type GroupedMasterRow = MasterRow & { components: ImportComponent[] };
export type CompositionPlanItem = {
  barcode: string; artic: string | null;
  secondary_code?: string | null;
  source?: "secondary" | "explicit";
  product_id: string | null;
  before: {revision:number;components:{erp_id:string;barcode:string|null;name:string;required_quantity:number}[]} | null;
  components: {erp_id:string;barcode:string;name:string;required_quantity:number;internal_code:string|null;artic_mismatch:boolean}[];
  changed: boolean;
};

// One sellable variant per commercial barcode. Artic is independent of website families. Multiple lines
// require the same explicit commercial barcode and individual ERP components.
// Never guess identity, price or conflicting values. Secondary resolution proposes quantity 1 for review.
const metadata = ["artic","groupingCode","secondaryCode","name","subtitle","description","brand","material","colour","category","subcategories","seoTitle","seoDescription","isVisible","isActive","nameEn","subtitleEn","descriptionEn","colourEn","collection","size","variantGroup","badge","badgeEn"] as const;
export function groupMasterRows(rows: MasterRow[]): GroupedMasterRow[] {
  const groups = new Map<string,GroupedMasterRow>();
  const fail = (r:MasterRow,message:string,field:MasterField="barcode"):never => {throw new MasterFieldError(r?.rowNumber ?? 0,field,message);};
  for(const r of rows){
    if(!r||typeof r!=="object"||!Number.isSafeInteger(r.rowNumber)||r.rowNumber<1||
      Object.hasOwn(r,"sku")||Object.hasOwn(r,"apexProductCode")||Object.hasOwn(r,"components"))
      fail(r,"არასწორი სტრიქონი ან ძველი შაბლონი.");
    const barcode=r.barcode;
    if(!isBusinessCode(barcode)||barcode.length>60||isSampleIdentifier(barcode)||/^EXAMPLE-/i.test(barcode))
      return fail(r,"არასწორი პროდუქტის შტრიხკოდი.","barcode");
    if(r.variantGroup!=null&&(!isBusinessCode(r.variantGroup)||r.variantGroup.length<2||r.variantGroup.length>80||/^EXAMPLE-/i.test(r.variantGroup)))fail(r,"არასწორი ვარიანტის ჯგუფი.","variantGroup");
    if(r.artic!=null&&!isBusinessCode(r.artic))fail(r,"არასწორი არტიკული.","artic");
    if(r.groupingCode!=null&&!isBusinessCode(r.groupingCode))fail(r,"არასწორი დაჯგუფების კოდი.","groupingCode");
    if(r.secondaryCode!=null&&(!isBusinessCode(r.secondaryCode)||isSampleIdentifier(r.secondaryCode)||/^EXAMPLE-/i.test(r.secondaryCode)))fail(r,"მიუთითეთ ERP-ში არსებული დამატებითი კოდი.","secondaryCode");
    if(r.secondaryCode!=null&&r.groupingCode!=null&&r.groupingCode!==r.secondaryCode)fail(r,"Secondary Code და დაჯგუფების კოდი განსხვავდება.","secondaryCode");
    if(r.secondaryCode!=null&&r.isVisible===true)fail(r,"შემადგენლობის იმპორტით გამოქვეყნება დაუშვებელია.","isVisible");
    const hasComponent=r.componentBarcode!=null || r.componentQuantity!=null;
    let component:ImportComponent|undefined;
    if(hasComponent){
      const code=r.componentBarcode, quantity=r.componentQuantity;
      if(!isBusinessCode(code)||isSampleIdentifier(code)||/^EXAMPLE-/i.test(code)||code===barcode)
        return fail(r,"მიუთითეთ განსხვავებული ERP კომპონენტის შტრიხკოდი.","componentBarcode");
      if(typeof quantity!=="string"||!/^[1-9][0-9]{0,4}$/.test(quantity)||Number(quantity)>10000)
        return fail(r,"მიუთითეთ მთელი რაოდენობა 1–10000.","componentQuantity");
      if(r.isVisible===true)fail(r,"შემადგენლობის იმპორტით გამოქვეყნება დაუშვებელია.","isVisible");
      component={barcode:code,required_quantity:Number(quantity)};
    }
    const existing=groups.get(barcode);
    if(!existing){
      const {componentBarcode:_c,componentQuantity:_q,...product}=r;
      groups.set(barcode,{...product,components:component?[component]:[]});
      continue;
    }
    if(!component||!existing.components.length)
      return fail(r,"განმეორებული შტრიხკოდი — მხოლოდ ერთი შემადგენლობის კომპონენტების სტრიქონებზეა დაშვებული.","barcode");
    if(existing.components.some(c=>c.barcode===component!.barcode)||existing.components.length>=100)
      fail(r,"განმეორებული კომპონენტი ან 100-ზე მეტი კომპონენტი.","componentBarcode");
    for(const key of metadata){
      const next=r[key], current=existing[key];
      if(next==null)continue;
      if(current!=null&&JSON.stringify(current)!==JSON.stringify(next))
        fail(r,`პროდუქტის მონაცემები განსხვავდება: ${key}. შეავსეთ მხოლოდ პირველ სტრიქონზე ან მიუთითეთ იდენტური მნიშვნელობა.`,key);
      // Fields share their original runtime types; no coercion or overwrite.
      Object.assign(existing,{[key]:next});
    }
    existing.components.push(component);
  }
  for(const product of groups.values()){
    if(product.secondaryCode!=null){
      if(product.groupingCode!=null&&product.groupingCode!==product.secondaryCode)fail(product,"Secondary Code და დაჯგუფების კოდი განსხვავდება.","secondaryCode");
      product.groupingCode=product.secondaryCode;
      if(product.isVisible===true)fail(product,"შემადგენლობის იმპორტით გამოქვეყნება დაუშვებელია.","isVisible");
    }
    for(const component of product.components){
      if(groups.has(component.barcode)){
        const source=rows.find(r=>r.barcode===product.barcode&&r.componentBarcode===component.barcode)??product;
        fail(source,"ERP კომპონენტი იმავე ფაილში ცალკე პროდუქტადაც არის მითითებული.","componentBarcode");
      }
    }
  }
  return [...groups.values()];
}
