import assert from "node:assert/strict";
import { availableCompleteUnits, componentDemand, validateComponents } from "../src/modules/catalogue/components";
const bom = [{erp_id:"001",required_quantity:1},{erp_id:"002",required_quantity:4}];
assert.equal(validateComponents(bom)[0].erp_id,"001");
assert.throws(()=>validateComponents([...bom,bom[0]]));
assert.throws(()=>validateComponents([{erp_id:"1",required_quantity:1.5}]));
const eligible=new Set(["A","B"]);
const stock=[{erp_id:"001",warehouse_id:"A",on_hand:12,reserved:0},{erp_id:"002",warehouse_id:"A",on_hand:20,reserved:4},
{erp_id:"001",warehouse_id:"B",on_hand:5,reserved:0},{erp_id:"002",warehouse_id:"B",on_hand:3,reserved:0}];
assert.equal(availableCompleteUnits(bom,stock,eligible),4);
assert.equal(availableCompleteUnits(bom,[stock[0],stock[3]],eligible),0);
assert.equal(availableCompleteUnits([],stock,eligible),0);
assert.throws(()=>availableCompleteUnits(bom,[stock[0],stock[0]],eligible));
assert.deepEqual([...componentDemand([{quantity:2,components:bom},{quantity:1,components:[{erp_id:"002",required_quantity:1}]}])],[["001",2],["002",9]]);
assert.throws(()=>componentDemand([{quantity:1,components:[]}]));
console.log("component mapping domain: OK");
