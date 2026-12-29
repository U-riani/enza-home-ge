import type { MasterRow } from "./productMaster";
import { isBusinessCode } from "@/modules/catalogue/product-identity";
import { isSampleIdentifier } from "./sample-row";

export type ImportComponent = { barcode: string; required_quantity: number };
export type GroupedMasterRow = MasterRow & { components: ImportComponent[] };
export type CompositionPlanItem = {
  barcode: string; artic: string;
  product_id: string | null;
  before: {revision:number;components:{erp_id:string;barcode:string|null;name:string;required_quantity:number}[]} | null;
  components: {erp_id:string;barcode:string;name:string;required_quantity:number}[];
  changed: boolean;
};

// One commercial product per exact Artic within a workbook. Multiple lines
// require the same explicit commercial barcode and individual ERP components.
// Never guess a name, price, quantity, barcode or which conflicting row wins.
const metadata = ["groupingCode","name","subtitle","description","brand","material","colour","category","subcategories","seoTitle","seoDescription","isVisible","isActive","nameEn","subtitleEn","descriptionEn","colourEn","collection","size","variantGroup","badge","badgeEn"] as const;
export function groupMasterRows(rows: MasterRow[]): GroupedMasterRow[] {
  const groups = new Map<string,GroupedMasterRow>();
  const byArtic = new Map<string,string>();
  const fail = (r:MasterRow,message:string):never => {throw new Error(`სტრიქონი ${r?.rowNumber ?? "?"}: ${message}`);};
  for(const r of rows){
    if(!r||typeof r!=="object"||!Number.isSafeInteger(r.rowNumber)||r.rowNumber<1||
      Object.hasOwn(r,"sku")||Object.hasOwn(r,"apexProductCode")||Object.hasOwn(r,"components"))
      fail(r,"არასწორი სტრიქონი ან ძველი შაბლონი.");
    const barcode=r.barcode;
    if(!isBusinessCode(barcode)||barcode.length>60||isSampleIdentifier(barcode))
      throw new Error(`სტრიქონი ${r.rowNumber}: არასწორი პროდუქტის შტრიხკოდი.`);
    if([r.artic,r.groupingCode].some(v=>v!=null&&!isBusinessCode(v)))fail(r,"არასწორი არტიკული ან დაჯგუფების კოდი.");
    const artic=r.artic ?? null;
    const hasComponent=r.componentBarcode!=null || r.componentQuantity!=null;
    let component:ImportComponent|undefined;
    if(hasComponent){
      const code=r.componentBarcode, quantity=r.componentQuantity;
      if(!artic||!isBusinessCode(code)||isSampleIdentifier(code)||code===barcode||
        typeof quantity!=="string"||!/^[1-9][0-9]{0,4}$/.test(quantity)||Number(quantity)>10000)
        throw new Error(`სტრიქონი ${r.rowNumber}: შემადგენლობისთვის მიუთითეთ არტიკული, განსხვავებული ERP კომპონენტის შტრიხკოდი და მთელი რაოდენობა (1–10000).`);
      if(r.isVisible===true)fail(r,"შემადგენლობის იმპორტით გამოქვეყნება დაუშვებელია.");
      component={barcode:code,required_quantity:Number(quantity)};
    }
    if(artic){
      const other=byArtic.get(artic);
      if(other&&other!==barcode)fail(r,`არტიკული ${artic}: მიუთითეთ ერთი საერთო პროდუქტის შტრიხკოდი და ცალკე კომპონენტების შტრიხკოდები.`);
      byArtic.set(artic,barcode);
    }
    const existing=groups.get(barcode);
    if(!existing){
      const {componentBarcode:_c,componentQuantity:_q,...product}=r;
      groups.set(barcode,{...product,components:component?[component]:[]});
      continue;
    }
    if(!component||!existing.components.length||!artic||existing.artic!==artic)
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
    for(const component of product.components){
      if(groups.has(component.barcode))fail(product,"ERP კომპონენტი იმავე ფაილში ცალკე პროდუქტადაც არის მითითებული.");
    }
  }
  return [...groups.values()];
}
