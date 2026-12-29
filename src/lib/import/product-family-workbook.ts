import { MASTER_FIELDS, parseProductMasterSheet, type MasterField, type MasterSheetParse } from "./productMaster";
import type { Sheet } from "./parse";
import { isBusinessCode } from "@/modules/catalogue/product-identity";

// Three logical sheets. Shared metadata is copied into the existing sellable
// rows, linked by variant_group. No separate family table or automatic BOM.
const shared = ["variantGroup","name","subtitle","description","brand","material","category","subcategories","seoTitle","seoDescription","nameEn","subtitleEn","descriptionEn","collection","badge","badgeEn"] as const;
const variant = ["barcode","variantGroup","artic","groupingCode","colour","colourEn","size","isVisible","isActive"] as const;
const component = ["barcode","componentBarcode","componentQuantity"] as const;
const all = [...new Set<MasterField>([...shared,...variant,...component])];
const norm=(x:unknown)=>String(x??"").trim().toLowerCase().replace(/\s+/g," ");
const example=(x:string)=>/^EXAMPLE-/i.test(x);
const georgian:Partial<Record<MasterField,string>>={
  variantGroup:"ვარიანტის ჯგუფი",name:"დასახელება",subtitle:"ქვესათაური",description:"აღწერა",brand:"ბრენდი",material:"მასალა",
  category:"კატეგორია",subcategories:"ქვეკატეგორია",seoTitle:"SEO სათაური",seoDescription:"SEO აღწერა",
  nameEn:"დასახელება EN",subtitleEn:"ქვესათაური EN",descriptionEn:"აღწერა EN",collection:"კოლექცია",badge:"ბეჯი",badgeEn:"ბეჯი EN",
  barcode:"შტრიხკოდი",artic:"არტიკული",groupingCode:"დაჯგუფების კოდი",colour:"ფერი",colourEn:"ფერი EN",size:"ზომა",
  isVisible:"ხილული",isActive:"აქტიური",componentBarcode:"კომპონენტის შტრიხკოდი",componentQuantity:"საჭირო რაოდენობა"
};
const header=(f:MasterField)=>georgian[f]??MASTER_FIELDS[f][0];
type Cells=Partial<Record<MasterField,string>>;
type NamedSheet={name:string;sheet:Sheet};
function table(sheet:Sheet, fields:readonly MasterField[], required:readonly MasterField[], name:string):Cells[]{
  const h=sheet[0]??[];
  const cols=new Map<MasterField,number>();
  for(const f of fields){
    const matches=h.map((v,i)=>(MASTER_FIELDS[f] as readonly string[]).includes(norm(v))?i:-1).filter(i=>i>=0);
    if(matches.length>1)throw Error(name+": duplicate column "+f);
    if(matches.length)cols.set(f,matches[0]);
  }
  if(required.some(f=>!cols.has(f)))throw Error(name+": missing required columns");
  // Unknown nonempty headers are rejected rather than silently losing data.
  const used=new Set(cols.values());
  if(h.some((v,i)=>norm(v)!==""&&!used.has(i)&&norm(v)!=="შენიშვნა"))throw Error(name+": unknown column");
  return sheet.slice(1).filter(r=>r.some(v=>String(v??"").trim()!=="")).map(r=>{
    const cells:Cells={};
    for(const [f,i] of cols)cells[f]=String(r[i]??"");
    return cells;
  });
}
function key(v:string|undefined, name:string, max=200):string{
  if(!isBusinessCode(v)||v.length>max)throw Error(name+": invalid or missing identifier");
  return v;
}
export function parseProductFamilyWorkbook(sheets:NamedSheet[]):MasterSheetParse{
  const hasFamily=sheets.some(s=>["products","variants","components"].includes(s.name.toLowerCase()));
  if(!hasFamily){
    if(sheets.length!==1)throw Error("Product Master: use one legacy sheet or Products / Variants / Components.");
    return parseProductMasterSheet(sheets[0].sheet);
  }
  const get=(name:string)=>{const found=sheets.filter(s=>s.name.toLowerCase()===name.toLowerCase());if(found.length!==1)throw Error("Missing or duplicate sheet: "+name);return found[0].sheet;};
  if(sheets.length!==3)throw Error("Use exactly Products, Variants and Components sheets.");
  const products=table(get("Products"),shared,["variantGroup","name"],"Products");
  const variants=table(get("Variants"),variant,["barcode","variantGroup"],"Variants");
  const components=table(get("Components"),component,component,"Components");
  const families=new Map<string,Cells>(), variantsByCode=new Map<string,Cells>(), parts=new Map<string,Cells[]>();
  let skipped=0;
  for(const p of products){
    const id=key(p.variantGroup,"Products",80);
    if(example(id)){skipped++;continue;}
    if(families.has(id)||!p.name?.trim())throw Error("Products: duplicate group or missing name: "+id);
    families.set(id,p);
  }
  for(const v of variants){
    const id=key(v.barcode,"Variants",60), family=key(v.variantGroup,"Variants",80);
    if(example(id)&&example(family)){skipped++;continue;}
    if(example(id)||example(family))throw Error("Variants: replace both sample references: "+id);
    if(!families.has(family)||variantsByCode.has(id))throw Error("Variants: unknown family or duplicate barcode: "+id);
    variantsByCode.set(id,{...families.get(family),...v});
  }
  for(const c of components){
    const id=key(c.barcode,"Components",60), physical=key(c.componentBarcode,"Components");
    if(example(id)&&example(physical)){skipped++;continue;}
    if(example(id)||example(physical)||!variantsByCode.has(id))throw Error("Components: unknown variant or sample reference: "+id);
    const list=parts.get(id)??[];
    list.push(c);parts.set(id,list);
  }
  const usedFamilies=new Set([...variantsByCode.values()].map(v=>v.variantGroup));
  for(const id of families.keys())if(!usedFamilies.has(id))throw Error("Products: no variant for "+id);
  const rows:string[][]=[all.map(header)];
  for(const [id,v] of variantsByCode){
    for(const c of parts.get(id)??[{}]){const row={...v,...c};rows.push(all.map(f=>row[f]??""));}
  }
  if(rows.length>20001)throw Error("Product Master: maximum 20,000 component/variant rows.");
  const parsed=parseProductMasterSheet(rows);
  return {...parsed,skipped:parsed.skipped+skipped};
}

// Reserved EXAMPLE-* identifiers are never staged. Replace all references
// consistently with real commercial/ERP codes before importing.
export function productFamilyTemplateSheets(){
  const productRows:Cells[]=[
    {variantGroup:"EXAMPLE-SOMNI",name:"SOMNI საწოლი",nameEn:"SOMNI Bed",category:"bedroom",subcategories:"beds",brand:"Enza Home",collection:"SOMNI"},
    {variantGroup:"EXAMPLE-DINING",name:"სასადილო მაგიდა",nameEn:"Dining Table",category:"dining",brand:"Enza Home"},
  ];
  const variantRows:Cells[]=[
    {barcode:"EXAMPLE-BED-160-BE",variantGroup:"EXAMPLE-SOMNI",artic:"ART-001",groupingCode:"GROUP-001",colour:"კრემისფერი",colourEn:"Beige",size:"160x200 cm",isVisible:"არა",isActive:"დიახ"},
    {barcode:"EXAMPLE-BED-180-GR",variantGroup:"EXAMPLE-SOMNI",artic:"ART-001",groupingCode:"GROUP-001",colour:"ნაცრისფერი",colourEn:"Grey",size:"180x200 cm",isVisible:"არა",isActive:"დიახ"},
    {barcode:"EXAMPLE-TABLE-120",variantGroup:"EXAMPLE-DINING",artic:"ART-002",groupingCode:"GROUP-002",colour:"ყავისფერი",colourEn:"Brown",size:"120x80 cm",isVisible:"არა",isActive:"დიახ"},
  ];
  const componentRows:Cells[]=[
    {barcode:"EXAMPLE-BED-160-BE",componentBarcode:"EXAMPLE-HEAD-160-BE",componentQuantity:"1"},
    {barcode:"EXAMPLE-BED-160-BE",componentBarcode:"EXAMPLE-BASE-160",componentQuantity:"1"},
    {barcode:"EXAMPLE-BED-180-GR",componentBarcode:"EXAMPLE-HEAD-180-GR",componentQuantity:"1"},
    {barcode:"EXAMPLE-BED-180-GR",componentBarcode:"EXAMPLE-BASE-180",componentQuantity:"1"},
    {barcode:"EXAMPLE-TABLE-120",componentBarcode:"EXAMPLE-TOP-120",componentQuantity:"1"},
    {barcode:"EXAMPLE-TABLE-120",componentBarcode:"EXAMPLE-LEG",componentQuantity:"4"},
  ];
  const sheet=(name:string,fields:readonly MasterField[],rows:Cells[])=>({name,headers:fields.map(header),rows:rows.map(r=>fields.map(f=>r[f]??""))});
  return [sheet("Products",shared,productRows),sheet("Variants",variant,variantRows),sheet("Components",component,componentRows)];
}
