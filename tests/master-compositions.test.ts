import assert from "node:assert/strict";
import {manualMasterParse,type ManualFamily} from "@/lib/import/manual-product";
import { groupMasterRows } from "@/lib/import/master-compositions";
import { parseProductMasterSheet } from "@/lib/import/productMaster";
const row=(n:number,code:string,quantity="1")=>({rowNumber:n,barcode:"SET-001",artic:"ART-001",componentBarcode:code,componentQuantity:quantity});
const a={...row(2,"0001"),name:"Complete bed",groupingCode:"GROUP"};
const b=row(3,"0002","2");
const grouped=groupMasterRows([a,b]);
assert.equal(grouped.length,1);
assert.equal(grouped[0].name,"Complete bed");
assert.deepEqual(grouped[0].components,[{barcode:"0001",required_quantity:1},{barcode:"0002",required_quantity:2}]);
assert.equal(groupMasterRows([{...a,barcode:"0001",componentBarcode:null,componentQuantity:null},{...b,barcode:"0002",componentBarcode:null,componentQuantity:null}]).length,2);
assert.throws(()=>groupMasterRows([a,{...b,name:"Different"}]),/განსხვავდება/);
assert.throws(()=>groupMasterRows([a,{...b,componentBarcode:"0001"}]));
assert.throws(()=>groupMasterRows([a,{...b,componentQuantity:null}]));
assert.throws(()=>groupMasterRows([a,{...b,componentQuantity:"1.5"}]));
assert.throws(()=>groupMasterRows([{...a,componentBarcode:"SET-001"}]));
assert.throws(()=>groupMasterRows([{...a,isVisible:true}]));
assert.throws(()=>groupMasterRows([{rowNumber:2,barcode:"A"},{rowNumber:3,barcode:"A"}]));
assert.throws(()=>groupMasterRows([a,b,{rowNumber:4,barcode:"0001",name:"Separate listing"}]));
assert.equal(groupMasterRows([{rowNumber:2,barcode:"00001",name:"Standalone"}])[0].barcode,"00001");
const parsed=parseProductMasterSheet([["Barcode","Artic","Component Barcode","Required Quantity","Name"],["SET-001","ART-001","0001","1","Complete bed"],["SET-001","ART-001","0002","2",""]]);
assert.equal(groupMasterRows(parsed.rows).length,1);
assert.equal(groupMasterRows(parsed.rows)[0].components[1].required_quantity,2);
console.log("Composition Product Master grouping and input validation passed");

const families=groupMasterRows([{...a,variantGroup:"somni"},{...b,barcode:"SET-002",variantGroup:"somni"}]);
assert.equal(families.length,2);
assert.equal(groupMasterRows([{...a,variantGroup:"somni"},{...b,barcode:"SET-002",variantGroup:"other"}]).length,2);

assert.equal(groupMasterRows([{...a,artic:null},{...b,artic:null}]).length,1);

const manual:ManualFamily={name:"Bed",nameEn:"",description:"",category:"bedroom",variantGroup:"",variants:[{id:1,barcode:"BED-1",size:"160x200",colour:"Grey",artic:"",groupingCode:"",parts:[{erpId:"A",barcode:"00001",name:"Head",quantity:"1"},{erpId:"B",barcode:"00002",name:"Base",quantity:"2"}]}]};
const created=groupMasterRows(manualMasterParse(manual).rows);
assert.equal(created.length,1);assert.equal(created[0].components.length,2);assert.equal(created[0].variantGroup,"family-BED-1");assert.equal(created[0].isVisible,false);
assert.throws(()=>manualMasterParse({...manual,variants:[{...manual.variants[0],parts:[]}]}));
assert.throws(()=>manualMasterParse({...manual,variants:[manual.variants[0],{...manual.variants[0],id:2,barcode:"BED-2"}]}));
console.log("Manual product creation uses the same validated composition rows");

const auto=groupMasterRows([{rowNumber:2,barcode:"BED-AUTO",secondaryCode:"BED-SET",name:"Bed"}])[0];
assert.equal(auto.groupingCode,"BED-SET");assert.equal(auto.secondaryCode,"BED-SET");assert.equal(auto.components.length,0);
assert.throws(()=>groupMasterRows([{rowNumber:2,barcode:"BED-AUTO",secondaryCode:"SET",groupingCode:"OTHER"}]));
assert.throws(()=>groupMasterRows([{rowNumber:2,barcode:"BED-AUTO",secondaryCode:"SET",isVisible:true}]));
assert.equal(groupMasterRows([{rowNumber:2,barcode:"LEGACY",groupingCode:"old"}])[0].secondaryCode,undefined);
assert.equal(manualMasterParse({...manual,variants:[{...manual.variants[0],secondaryCode:"SET",parts:[]}]}).rows[0].secondaryCode,"SET");
console.log("Secondary Code import and independent Artic checks passed");
