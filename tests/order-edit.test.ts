import {
  EDIT_MESSAGES, normaliseDeliveryFields, normaliseItemChanges,
} from "@/lib/order-edit";
import { ORDER_STATUSES, canEditOrderItems } from "@/lib/order-types";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- §25 item changes -------------------------------------------------
check("a quantity change survives", normaliseItemChanges([{ order_item_id: "a", quantity: 2 }]),
  [{ order_item_id: "a", quantity: 2 }]);
check("0 removes an existing line", normaliseItemChanges([{ order_item_id: "a", quantity: 0 }]),
  [{ order_item_id: "a", quantity: 0 }]);
check("a new line needs a quantity", normaliseItemChanges([{ sku: "1504023", quantity: 0 }]), []);
check("a new line is kept", normaliseItemChanges([{ sku: " 1504023 ", quantity: 1 }]),
  [{ sku: "1504023", quantity: 1 }]);
check("an id wins over a sku on the same entry",
  normaliseItemChanges([{ order_item_id: "a", sku: "x", quantity: 1 }]),
  [{ order_item_id: "a", quantity: 1 }]);
check("a negative quantity is dropped", normaliseItemChanges([{ order_item_id: "a", quantity: -1 }]), []);
check("a fractional quantity is dropped", normaliseItemChanges([{ order_item_id: "a", quantity: 1.5 }]), []);
check("a quantity typed as text still counts",
  normaliseItemChanges([{ order_item_id: "a", quantity: "3" }]), [{ order_item_id: "a", quantity: 3 }]);
check("nonsense is dropped, not passed on",
  normaliseItemChanges([null, 7, {}, { quantity: 1 }, { sku: "  ", quantity: 1 }]), []);
check("a non-array is nothing at all", normaliseItemChanges({ order_item_id: "a", quantity: 1 }), []);
check("no price may be sent with a line",
  Object.keys(normaliseItemChanges([
    { order_item_id: "a", quantity: 1, unit_price: 999 },
  ])[0]).sort(), ["order_item_id", "quantity"]);

// ---- §25 delivery fields ---------------------------------------------
check("a field is trimmed", normaliseDeliveryFields({ delivery_city: "  თბილისი " }),
  { delivery_city: "თბილისი" });
check("a blank field is not a change", normaliseDeliveryFields({ note: "   ", phone: "" }), {});
check("an unknown field is ignored",
  normaliseDeliveryFields({ total: "1", status: "COMPLETED", phone: "+995555123456" }),
  { phone: "+995555123456" });
check("a non-string is ignored", normaliseDeliveryFields({ phone: 995555123456 }), {});

// ---- §25 the locked statuses -----------------------------------------
check("an order APEX already holds is not editable", canEditOrderItems("CREATED_IN_APEX"), false);
check("a finished order is not editable", canEditOrderItems("COMPLETED"), false);
check("a refunded order is not editable", canEditOrderItems("REFUNDED"), false);
check("a new order is editable", canEditOrderItems("NEW"), true);
check("an already modified order is editable again", canEditOrderItems("MODIFIED"), true);
check("waiting for the customer's decision is editable",
  canEditOrderItems("AWAITING_CUSTOMER_DECISION"), true);
check("ready for APEX is still editable — nothing was created yet",
  canEditOrderItems("READY_FOR_APEX"), true);
check("every status has an answer",
  ORDER_STATUSES.filter((s) => typeof canEditOrderItems(s) !== "boolean"), []);

// the list the database raises ORDER_LOCKED for, copied here on purpose:
// if 0016 ever widens it this test is the thing that notices
check("the locked list is exactly the database's",
  ORDER_STATUSES.filter((s) => !canEditOrderItems(s)),
  ["CREATED_IN_APEX", "PROCESSING", "COMPLETED", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"]);

// ---- every refusal the database can raise has Georgian words ----------
for (const code of [
  "REASON_REQUIRED", "NO_CHANGES", "ORDER_NOT_FOUND", "ORDER_LOCKED",
  "ITEM_NOT_IN_ORDER", "ITEM_NOT_ORDERABLE", "BELOW_RETURNED_QUANTITY",
]) {
  check(`${code} is explained`, (EDIT_MESSAGES[code] ?? "").length > 10, true);
}
check("no two refusals share a message",
  new Set(Object.values(EDIT_MESSAGES)).size, Object.keys(EDIT_MESSAGES).length);
// the route matches a raised code by substring, so no code may contain another
check("no code is a substring of another",
  Object.keys(EDIT_MESSAGES).filter((a) =>
    Object.keys(EDIT_MESSAGES).some((b) => b !== a && b.includes(a))), []);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
