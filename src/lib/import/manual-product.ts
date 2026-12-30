import type { MasterRow, MasterSheetParse } from "./productMaster";
import { groupMasterRows } from "./master-compositions";
import { axesKey } from "@/lib/variants";
export type ManualPart={erpId:string;barcode:string;name:string;quantity:string};
export type ManualVariant={id:number;barcode:string;size:string;colour:string;artic:string;groupingCode:string;secondaryCode?:string;parts:ManualPart[]};
export type ManualFamily={name:string;nameEn:string;description:string;category:string;variantGroup:string;variants:ManualVariant[]};
export function manualMasterParse(f:ManualFamily):MasterSheetParse{
  if(!f.name.trim()||f.name.trim().length>300)throw Error("მიუთითეთ პროდუქტის დასახელება (1–300 სიმბოლო).");
  if(!f.category)throw Error("აირჩიეთ კატეგორია.");
  if(!f.variants.length||f.variants.length>40)throw Error("საჭიროა 1–40 ვარიანტი.");
  if(f.nameEn.trim().length>200||f.description.trim().length>4000)throw Error("ინგლისური დასახელება ან აღწერა ძალიან გრძელია.");
  const group=f.variantGroup.trim()||"family-"+f.variants[0].barcode;
  const seen=new Set<string>(), combinations=new Set<string>();
  const rows:MasterRow[]=[];
  for(const [i,v] of f.variants.entries()){
    const label="ვარიანტი "+(i+1)+": ";
    if(!v.barcode||seen.has(v.barcode))throw Error(label+"მიუთითეთ უნიკალური კომერციული შტრიხკოდი.");
    seen.add(v.barcode);
    if(v.size.trim().length>120||v.colour.trim().length>120)throw Error(label+"ზომა ან ფერი ძალიან გრძელია.");
    const pair=axesKey(v);
    if(combinations.has(pair))throw Error(label+"ამ ზომისა და ფერის კომბინაცია უკვე არსებობს. მიუთითეთ განსხვავებული ზომა ან ფერი.");
    combinations.add(pair);
    const shared={barcode:v.barcode,name:f.name.trim(),nameEn:f.nameEn.trim()||null,description:f.description.trim()||null,category:f.category,variantGroup:group,artic:v.artic||null,groupingCode:v.groupingCode||null,secondaryCode:v.secondaryCode||null,colour:v.colour.trim()||null,size:v.size.trim()||null,isVisible:false,isActive:true};
    if(!v.parts.length){if(!v.secondaryCode)throw Error(label+"მიუთითეთ ERP დამატებითი კოდი ან აირჩიეთ კომპონენტი.");rows.push({...shared,rowNumber:rows.length+2});continue;}
    for(const c of v.parts)rows.push({...shared,rowNumber:rows.length+2,componentBarcode:c.barcode,componentQuantity:c.quantity});
  }
  groupMasterRows(rows);
  return {rows,mapping:{},missingRequired:false,headerRow:1,skipped:0};
}
