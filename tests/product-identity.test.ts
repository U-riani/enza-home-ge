import assert from "node:assert/strict";
import {parseProductCodes,isProductId,isBusinessCode} from "../src/modules/catalogue/product-identity";
const codes={barcode:"000123",artic:"A-01",grouping_code:null};
assert.deepEqual(parseProductCodes(codes),codes);
assert.equal(isBusinessCode("001"),true);
assert.equal(isBusinessCode(" 001"),false);
assert.equal(isProductId("0076d8f7-d6a8-42b3-ba39-a87fd9273228"),true);
assert.equal(isProductId("000123"),false);
for(const bad of [null,[],{barcode:"01",artic:null},{...codes,sku:"01"},{...codes,barcode:123},{...codes,artic:""},{...codes,grouping_code:"x "},{...codes,barcode:"x".repeat(201)}])assert.throws(()=>parseProductCodes(bad));
assert.deepEqual(parseProductCodes({...codes,barcode:""},{expected:true}),{...codes,barcode:""});
console.log("Product identity API validation passed");

import {codesFromInputs,sameProductCodes} from "../src/modules/catalogue/product-identity";
assert.deepEqual(codesFromInputs({barcode:"0001",artic:"",grouping_code:"G01"}),{barcode:"0001",artic:null,grouping_code:"G01"});
assert.throws(()=>codesFromInputs({barcode:" 0001",artic:"",grouping_code:""}));
assert.equal(sameProductCodes({barcode:"001",artic:null,grouping_code:null},{barcode:"1",artic:null,grouping_code:null}),false);
