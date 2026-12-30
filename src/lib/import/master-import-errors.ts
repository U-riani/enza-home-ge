import type { MasterField, MasterSheetParse } from "./productMaster";

export type CellLocation = { sheet: string; row: number; column: number; header: string; value: string };
export type RowLocations = Partial<Record<MasterField, CellLocation>>;
export type WorkbookLocations = Record<number, RowLocations>;
export function excelColumn(index: number): string {
  let n=index+1, out="";
  while(n>0){n--;out=String.fromCharCode(65+n%26)+out;n=Math.floor(n/26);}
  return out;
}
export function cellAddress(c: CellLocation): string { return excelColumn(c.column)+c.row; }
export function describeCell(c: CellLocation): string {
  const raw=c.value.length>160?c.value.slice(0,160)+"…":c.value;
  return `${c.sheet}!${cellAddress(c)} · სტრიქონი ${c.row} · სვეტი ${excelColumn(c.column)} (${c.header}) · მნიშვნელობა: ${raw===""?"(ცარიელი)":JSON.stringify(raw)}`;
}
export class WorkbookCellError extends Error {
  constructor(public readonly cell:CellLocation, reason:string){
    super(describeCell(cell)+" — "+reason);
    this.name="WorkbookCellError";
  }
}
/** A row/field error from grouping. Its row is a staging key, not an Excel row. */
export class MasterFieldError extends Error {
  constructor(public readonly rowNumber:number,public readonly field:MasterField,public readonly reason:string){
    super(`სტრიქონი ${rowNumber} · ${field}: ${reason}`);
    this.name="MasterFieldError";
  }
}
export function locateMasterError(parse:MasterSheetParse,row:number,field:MasterField,reason:string):string {
  const cell=parse.locations?.[row]?.[field];
  return cell?describeCell(cell)+" — "+reason:`იმპორტის სტრიქონი ${row} · ${field}: ${reason}`;
}
export function masterRowReference(parse:MasterSheetParse,row:number):string {
  const c=parse.locations?.[row]?.barcode;
  return c?`${c.sheet}!${cellAddress(c)}`:`იმპორტის სტრიქონი ${row}`;
}
/** Resolve only explicit, known database error contracts, never guess a column. */
export function databaseImportMessage(raw:string,parse:MasterSheetParse):string {
  let message=raw;
  try {const json=JSON.parse(raw);if(typeof json.message==="string")message=json.message;}catch{/* Non-JSON transport error. */}
  const secondary=/^ERP_SECONDARY_INVALID: row (\d+): (.+)$/.exec(message);
  if(secondary){
    const number=Number(secondary[1]);
    const row=parse.rows.find(r=>r.rowNumber===number);
    const source=row?.secondaryCode?row:row?parse.rows.find(r=>r.barcode===row.barcode&&r.secondaryCode):undefined;
    return locateMasterError(parse,source?.rowNumber??number,"secondaryCode","ERP დამატებითი კოდი ვერ დადასტურდა: "+secondary[2]);
  }
  if(message.startsWith("ERP_COMPONENT_NOT_VERIFIED: component ")){
    // Match the exact pair, even when identifiers contain spaces.
    const matches=parse.rows.filter(r=>message===`ERP_COMPONENT_NOT_VERIFIED: component ${r.componentBarcode} for variant ${r.barcode} (missing, ambiguous or absent in ERP)`);
    if(matches.length===1)return locateMasterError(parse,matches[0].rowNumber,"componentBarcode","ERP კომპონენტი ვერ დადასტურდა — არ არსებობს, დუბლირებულია ან არაა აქტუალური.");
  }
  const collision=/^(?:INVALID_BARCODE_ROW: |LEGACY_BARCODE_COLLISION: row )(\d+)(?:\.|$)/.exec(message);
  if(collision)return locateMasterError(parse,Number(collision[1]),"barcode",message);
  const visible=/^(?:COMPOSITION_PUBLICATION_NOT_ENABLED|COMPOSITION_REQUIRES_HIDDEN_PRODUCT): (.+)$/.exec(message);
  if(visible){
    const r=parse.rows.find(r=>r.barcode===visible[1]);
    if(r)return locateMasterError(parse,r.rowNumber,"isVisible","შემადგენლობის მქონე ვარიანტი უნდა იყოს დამალული.");
  }
  return message;
}

/** Database row diagnostics have a known field in these cases. Other database
 * messages retain their actual text and staging/variant reference. */
export function previewRowMessage(parse:MasterSheetParse,row:number,message:string|null):string {
  const text=message??"";
  let field:MasterField|undefined;
  if(text.startsWith("კატეგორია ვერ მოიძებნა:"))field="category";
  else if(text==="New product requires Georgian name")field="name";
  else if(text.startsWith("Variant group requires"))field="variantGroup";
  else if(text.startsWith("SKU "))field="barcode";
  return field?locateMasterError(parse,row,field,text):text;
}
