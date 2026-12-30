import { MASTER_FIELDS, boolOrNull, parseProductMasterSheet, type MasterField, type MasterSheetParse } from "./productMaster";
import type { Sheet } from "./parse";
import { isBusinessCode } from "@/modules/catalogue/product-identity";
import { isSampleIdentifier } from "./sample-row";
import { WorkbookCellError, describeCell, excelColumn, type CellLocation, type RowLocations, type WorkbookLocations } from "./master-import-errors";

// Three logical sheets. Shared metadata is copied into the existing sellable
// rows, linked by variant_group. No separate family table or automatic BOM.
const shared = ["variantGroup","name","subtitle","description","brand","material","category","subcategories","seoTitle","seoDescription","nameEn","subtitleEn","descriptionEn","collection","badge","badgeEn"] as const;
const variant = ["barcode","variantGroup","artic","groupingCode","colour","colourEn","size","isVisible","isActive","secondaryCode"] as const;
const component = ["barcode","componentBarcode","componentQuantity"] as const;
const all = [...new Set<MasterField>([...shared,...variant,...component])];
const norm=(x:unknown)=>String(x??"").trim().toLowerCase().replace(/\s+/g," ");
const example=(x:string)=>/^EXAMPLE-/i.test(x);
const georgian:Partial<Record<MasterField,string>>={
  variantGroup:"ვარიანტის ჯგუფი",name:"დასახელება",subtitle:"ქვესათაური",description:"აღწერა",brand:"ბრენდი",material:"მასალა",
  category:"კატეგორია",subcategories:"ქვეკატეგორია",seoTitle:"SEO სათაური",seoDescription:"SEO აღწერა",
  nameEn:"დასახელება EN",subtitleEn:"ქვესათაური EN",descriptionEn:"აღწერა EN",collection:"კოლექცია",badge:"ბეჯი",badgeEn:"ბეჯი EN",
  barcode:"შტრიხკოდი",artic:"არტიკული",groupingCode:"დაჯგუფების კოდი",secondaryCode:"ERP დამატებითი კოდი",colour:"ფერი",colourEn:"ფერი EN",size:"ზომა",
  isVisible:"ხილული",isActive:"აქტიური",componentBarcode:"კომპონენტის შტრიხკოდი",componentQuantity:"საჭირო რაოდენობა"
};
const header=(f:MasterField)=>georgian[f]??MASTER_FIELDS[f][0];
type Cells=Partial<Record<MasterField,string>>;
type NamedSheet={name:string;sheet:Sheet};
type LocatedRow={cells:Cells;locations:RowLocations};
function table(sheet:Sheet, fields:readonly MasterField[], required:readonly MasterField[], name:string):LocatedRow[]{
  const h=sheet[0]??[];
  const cols=new Map<MasterField,number>();
  const atHeader=(i:number):CellLocation=>({sheet:name,row:1,column:i,header:String(h[i]??""),value:String(h[i]??"")});
  for(const f of fields){
    const matches=h.map((v,i)=>(MASTER_FIELDS[f] as readonly string[]).includes(norm(v))?i:-1).filter(i=>i>=0);
    if(matches.length>1)throw new WorkbookCellError(atHeader(matches[1]),"განმეორებული სათაური; პირველად მითითებულია "+excelColumn(matches[0])+"1.");
    if(matches.length)cols.set(f,matches[0]);
  }
  const missing=required.filter(f=>!cols.has(f));
  if(missing.length)throw Error(name+" · სტრიქონი 1 — აკლია სავალდებულო სვეტი: "+missing.map(header).join(", "));
  const used=new Set(cols.values());
  const unknown=h.findIndex((v,i)=>norm(v)!==""&&!used.has(i)&&norm(v)!=="შენიშვნა");
  if(unknown>=0)throw new WorkbookCellError(atHeader(unknown),"უცნობი სვეტი.");
  const out:LocatedRow[]=[];
  // Index BEFORE skipping blank rows: Excel row numbers must not shift.
  for(let i=1;i<sheet.length;i++){
    const r=sheet[i]??[];
    if(!r.some(v=>String(v??"").trim()!==""))continue;
    const cells:Cells={},locations:RowLocations={};
    for(const [f,c] of cols){
      const value=String(r[c]??"");
      cells[f]=value;
      locations[f]={sheet:name,row:i+1,column:c,header:String(h[c]),value};
    }
    const stray=r.findIndex((v,c)=>String(v??"").trim()!==""&&norm(h[c])==="");
    if(stray>=0)throw new WorkbookCellError({sheet:name,row:i+1,column:stray,header:"(სათაურის გარეშე)",value:String(r[stray])},"მონაცემს სვეტის სათაური არ აქვს.");
    out.push({cells,locations});
  }
  return out;
}
function fail(r:LocatedRow,field:MasterField,reason:string):never {
  const c=r.locations[field];
  if(c)throw new WorkbookCellError(c,reason);
  throw Error(reason+" — აკლია სვეტი: "+header(field));
}
function key(r:LocatedRow,f:MasterField,max=200,min=1):string{
  const v=r.cells[f];
  if(!isBusinessCode(v)||v.length>max||v.length<min)
    return fail(r,f,v==null||v===""?"სავალდებულო მნიშვნელობა აკლია.":v!==v.trim()?"კოდის დასაწყისში ან ბოლოში გამოტოვებული სივრცეა.":`კოდის სიგრძე უნდა იყოს ${min}–${max} სიმბოლო.`);
  if(isSampleIdentifier(v))return fail(r,f,"ჩაანაცვლეთ ნიმუშის კოდი რეალური მნიშვნელობით.");
  return v;
}
function checkOptional(r:LocatedRow,f:MasterField){
  if(r.cells[f]!=null&&r.cells[f]!=="")key(r,f);
}
const maxLengths:Partial<Record<MasterField,number>>={
  name:300,subtitle:300,description:4000,brand:120,material:200,colour:120,
  category:80,seoTitle:200,seoDescription:400,nameEn:200,subtitleEn:300,
  descriptionEn:4000,colourEn:120,collection:120,size:120,badge:40,badgeEn:40
};
function checkLengths(r:LocatedRow){
  for(const [f,max] of Object.entries(maxLengths) as [MasterField,number][]){
    const value=r.cells[f]?.trim()??"";
    if([...value].length>max)fail(r,f,"მაქსიმუმ "+max+" სიმბოლოა დაშვებული.");
  }
}
function checkFlag(r:LocatedRow,f:"isVisible"|"isActive"){
  const v=r.cells[f];
  if(v&&v.trim()&&boolOrNull(v)===null)fail(r,f,"მიუთითეთ დიახ ან არა.");
}
export function parseProductFamilyWorkbook(sheets:NamedSheet[]):MasterSheetParse{
  const hasFamily=sheets.some(s=>["products","variants","components"].includes(s.name.toLowerCase()));
  if(!hasFamily){
    if(sheets.length!==1)throw Error("Product Master: use one legacy sheet or Products / Variants / Components.");
    const {name,sheet}=sheets[0], parsed=parseProductMasterSheet(sheet);
    const locations:WorkbookLocations={};
    const h=sheet[parsed.headerRow-1]??[];
    for(const r of parsed.rows){
      const cols:RowLocations={};
      for(const f of Object.keys(parsed.mapping) as MasterField[]){
        const c=h.findIndex(v=>(MASTER_FIELDS[f] as readonly string[]).includes(norm(v)));
        if(c>=0)cols[f]={sheet:name,row:r.rowNumber,column:c,header:String(h[c]),value:String(sheet[r.rowNumber-1]?.[c]??"")};
      }
      locations[r.rowNumber]=cols;
      const cells:Cells={};for(const [f,c] of Object.entries(cols) as [MasterField,CellLocation][])cells[f]=c.value;
      const located={cells,locations:cols};checkLengths(located);checkFlag(located,"isVisible");checkFlag(located,"isActive");
    }
    return {...parsed,locations};
  }
  const get=(name:string)=>{const found=sheets.filter(s=>s.name.toLowerCase()===name.toLowerCase());if(found.length!==1)throw Error("Missing or duplicate sheet: "+name);return found[0];};
  if(sheets.length!==3)throw Error("Use exactly Products, Variants and Components sheets.");
  const pSheet=get("Products"),vSheet=get("Variants"),cSheet=get("Components");
  const products=table(pSheet.sheet,shared,["variantGroup","name"],pSheet.name);
  const variants=table(vSheet.sheet,variant,["barcode","variantGroup"],vSheet.name);
  const components=table(cSheet.sheet,component,component,cSheet.name);
  const families=new Map<string,LocatedRow>(), variantsByCode=new Map<string,LocatedRow>(), parts=new Map<string,LocatedRow[]>();
  let skipped=0;
  for(const p of products){
    const id=key(p,"variantGroup",80,2);
    if(example(id)){skipped++;continue;}
    const previous=families.get(id);
    if(previous)fail(p,"variantGroup","განმეორებული ჯგუფი. პირველი: "+describeCell(previous.locations.variantGroup!));
    if(!p.cells.name?.trim())fail(p,"name","პროდუქტის დასახელება სავალდებულოა.");
    checkLengths(p);
    families.set(id,p);
  }
  for(const v of variants){
    const id=key(v,"barcode",60), family=key(v,"variantGroup",80,2);
    if(example(id)&&example(family)){skipped++;continue;}
    if(example(id))fail(v,"barcode","ჩაანაცვლეთ ნიმუშის შტრიხკოდი.");
    if(example(family))fail(v,"variantGroup","ჩაანაცვლეთ ნიმუშის ჯგუფი.");
    const product=families.get(family);
    if(!product)fail(v,"variantGroup","ასეთი ჯგუფი Products ფურცელზე არ არის.");
    const previous=variantsByCode.get(id);
    if(previous)fail(v,"barcode","განმეორებული შტრიხკოდი. პირველი: "+describeCell(previous.locations.barcode!));
    checkOptional(v,"artic");checkOptional(v,"groupingCode");checkOptional(v,"secondaryCode");
    checkFlag(v,"isVisible");checkFlag(v,"isActive");checkLengths(v);
    variantsByCode.set(id,{cells:{...product!.cells,...v.cells},locations:{...product!.locations,...v.locations}});
  }
  for(const c of components){
    const id=key(c,"barcode",60), physical=key(c,"componentBarcode");
    if(example(id)&&example(physical)){skipped++;continue;}
    if(example(id)||!variantsByCode.has(id))fail(c,"barcode","ასეთი ვარიანტი Variants ფურცელზე არ არის.");
    if(example(physical))fail(c,"componentBarcode","ჩაანაცვლეთ ნიმუშის ERP შტრიხკოდი.");
    if(id===physical)fail(c,"componentBarcode","ERP და კომერციული შტრიხკოდი უნდა განსხვავდებოდეს.");
    const quantity=c.cells.componentQuantity??"";
    if(!/^[1-9][0-9]{0,4}$/.test(quantity)||Number(quantity)>10000)fail(c,"componentQuantity","მიუთითეთ მთელი რაოდენობა 1–10000.");
    const list=parts.get(id)??[];
    const previous=list.find(p=>p.cells.componentBarcode===physical);
    if(previous)fail(c,"componentBarcode","განმეორებული კომპონენტი. პირველი: "+describeCell(previous.locations.componentBarcode!));
    if(list.length>=100)fail(c,"componentBarcode","ერთ ვარიანტზე მაქსიმუმ 100 კომპონენტია დაშვებული.");
    if(variantsByCode.has(physical))fail(c,"componentBarcode","ERP კომპონენტი ამავე ფაილში კომერციულ ვარიანტადაც არის მითითებული.");
    list.push(c);parts.set(id,list);
  }
  const usedFamilies=new Set([...variantsByCode.values()].map(v=>v.cells.variantGroup));
  for(const [id,p] of families)if(!usedFamilies.has(id))fail(p,"variantGroup","ამ ჯგუფისთვის Variants ფურცელზე ვარიანტი არ არის.");
  const rows:string[][]=[all.map(header)];
  const locations:WorkbookLocations={};
  for(const [id,v] of variantsByCode){
    for(const c of parts.get(id)??[{cells:{},locations:{}}]){
      const row={...v.cells,...c.cells};
      rows.push(all.map(f=>row[f]??""));
      // Component barcode/quantity refer to Components; commercial fields
      // always refer to Variants or Products, not the flattened staging row.
      locations[rows.length]={...v.locations,...c.locations,barcode:v.locations.barcode};
    }
  }
  if(rows.length>20001)throw Error("Product Master: maximum 20,000 component/variant rows.");
  const parsed=parseProductMasterSheet(rows);
  return {...parsed,locations,skipped:parsed.skipped+skipped};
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

// Local-only, explicitly test-labelled examples. The component barcodes
// were confirmed in the local ERP query. Leave website Artic blank so
// these examples don't claim an Artic already assigned to a real family.
// Existing TEST-FORTUNA-* / TEST-PEDIC-* rows are not reused.
export function localProductFamilyTemplateSheets(){
  const products:Cells[]=[
    {variantGroup:"test-template-fortuna",name:"TEST — FORTUNA 3-ადგილიანი გასაშლელი დივანი",nameEn:"TEST — FORTUNA 3 Seater Sofa Bed",category:"soft",brand:"Enza Home",collection:"FORTUNA"},
    {variantGroup:"test-template-pedic",name:"TEST — SUPREME PEDIC საწოლი",nameEn:"TEST — SUPREME PEDIC Bed",category:"bedroom",brand:"Enza Home",collection:"SUPREME PEDIC"},
  ];
  const variants:Cells[]=[
    {barcode:"TEST-TEMPLATE-FORTUNA-206",variantGroup:"test-template-fortuna",groupingCode:"TEST-TEMPLATE-FORTUNA",colour:"ლურჯი",colourEn:"Blue",isVisible:"არა",isActive:"დიახ"},
    {barcode:"TEST-TEMPLATE-FORTUNA-201",variantGroup:"test-template-fortuna",groupingCode:"TEST-TEMPLATE-FORTUNA",colour:"ლურჯი",colourEn:"Blue",isVisible:"არა",isActive:"დიახ"},
    {barcode:"TEST-TEMPLATE-PEDIC-160",variantGroup:"test-template-pedic",groupingCode:"TEST-TEMPLATE-PEDIC",colour:"ნაცრისფერი",colourEn:"Grey",size:"160x200 cm",isVisible:"არა",isActive:"დიახ"},
  ];
  const components:Cells[]=[
    {barcode:"TEST-TEMPLATE-FORTUNA-206",componentBarcode:"1369551",componentQuantity:"1"},
    {barcode:"TEST-TEMPLATE-FORTUNA-201",componentBarcode:"1369552",componentQuantity:"1"},
    {barcode:"TEST-TEMPLATE-PEDIC-160",componentBarcode:"1492285",componentQuantity:"1"},
    {barcode:"TEST-TEMPLATE-PEDIC-160",componentBarcode:"1492319",componentQuantity:"1"},
  ];
  const sheet=(name:string,fields:readonly MasterField[],rows:Cells[],notes:string[])=>({
    name,headers:[...fields.map(header),"შენიშვნა"],
    rows:rows.map((r,i)=>[...fields.map(f=>r[f]??""),notes[i]??""]),
  });
  return [
    sheet("Products",shared,products,["ლოკალური ტესტი — ორი ERP ვარიანტი; არ გამოიყენოთ რეალურ კატალოგში.","ლოკალური ტესტი — ბაზა და საწოლის თავი; არ გამოიყენოთ რეალურ კატალოგში."]),
    sheet("Variants",variant,variants,["ERP არტიკული 10706; AR:206 — ზომა და სხვა განსხვავებები გადასამოწმებელია.","ERP არტიკული 10706; AR:201 — ზომა და სხვა განსხვავებები გადასამოწმებელია.","ERP არტიკული 12020; 160x200 სმ. სატესტო არტიკული ცარიელია, რათა არსებული ჯგუფები არ შეიცვალოს."]),
    sheet("Components",component,components,["FORTUNA AR:206","FORTUNA AR:201","SUPREME PEDIC BASE 160X200","SUPREME PEDIC HEADBOARD 160"]),
  ];
}

/** A short local template for daily use; the original three sheets remain
 * available for larger catalogues. One line per ERP part, repeat the same
 * commercial barcode for a composed variant. */
export function localSimpleProductTemplateSheets(){
 const source=localProductFamilyTemplateSheets().map(s=>({name:s.name,sheet:[s.headers,...s.rows]}));
 const rows=parseProductFamilyWorkbook(source).rows;
 const fields:MasterField[]=["barcode","name","variantGroup","category","size","colour","secondaryCode","componentBarcode","componentQuantity","artic","groupingCode","isVisible","isActive","nameEn","colourEn","description"];
 return [{name:"Product Master",headers:fields.map(header),rows:rows.map(r=>fields.map(f=>{const v=r[f];return typeof v==="boolean"?(v?"დიახ":"არა"):Array.isArray(v)?v.join("; "):String(v??"");}))}];
}

// No actual Secondary Codes have been confirmed. The reference rows are
// skipped until the EXAMPLE- identifiers are replaced with actual values.
export function secondaryProductTemplateSheets(){
  const fields:MasterField[]=["barcode","name","variantGroup","category","size","colour","secondaryCode","componentBarcode","componentQuantity","artic","isVisible","isActive","nameEn","colourEn","description",...shared.filter(f=>!["variantGroup","name","category","nameEn","description"].includes(f))];
  const rows:Cells[]=[
    {barcode:"EXAMPLE-SOMNI-160-GR",name:"SOMNI საწოლი",variantGroup:"EXAMPLE-SOMNI",category:"bedroom",size:"160x200",colour:"ნაცრისფერი",colourEn:"Grey",secondaryCode:"EXAMPLE-ERP-SOMNI-160-GR",isVisible:"არა",isActive:"დიახ",nameEn:"SOMNI Bed"},
    {barcode:"EXAMPLE-SOMNI-180-BE",name:"SOMNI საწოლი",variantGroup:"EXAMPLE-SOMNI",category:"bedroom",size:"180x200",colour:"კრემისფერი",colourEn:"Beige",secondaryCode:"EXAMPLE-ERP-SOMNI-180-BE",isVisible:"არა",isActive:"დიახ",nameEn:"SOMNI Bed"},
    {barcode:"EXAMPLE-TABLE-120",name:"სასადილო მაგიდა",variantGroup:"EXAMPLE-TABLE",category:"dining",size:"120x80",colour:"ყავისფერი",secondaryCode:"EXAMPLE-ERP-TABLE-120",isVisible:"არა",isActive:"დიახ",nameEn:"Dining Table"},
  ];
  return [{name:"Product Master",headers:[...fields.map(header),"შენიშვნა"],rows:rows.map(r=>[...fields.map(f=>r[f]??""),"ნიმუში: შეცვალეთ EXAMPLE- კოდები რეალური მნიშვნელობებით. ERP კომპონენტები მოიძებნება დამატებითი კოდით; რაოდენობა 1 თითოეულზე — გადაამოწმეთ პრევიუ."])}];
}
