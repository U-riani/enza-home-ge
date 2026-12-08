import { groupRows, idList } from "@/lib/group-rows";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * A screen of orders now reads payments, refunds, returns and the audit trail
 * in ONE query each rather than one per order. If this grouping is wrong it
 * does not throw — it shows one customer's payment under another customer's
 * name, which is the worst kind of bug an order screen can have.
 */
const rows = [
  { order_id: "a", amount: "10" },
  { order_id: "b", amount: "20" },
  { order_id: "a", amount: "30" },
];
const by = groupRows(rows, (r) => r.order_id);
check("every row lands on its own order", [by.a.length, by.b.length], [2, 1]);
check("…in the order the database returned them",
  by.a.map((r) => r.amount), ["10", "30"]);
check("an order with no rows is simply absent", by.c, undefined);
check("a row with no id is dropped, not attached to the first order",
  groupRows([{ order_id: "", amount: "9" }], (r) => r.order_id), {});
check("nothing in, nothing out", groupRows([], (r: { order_id: string }) => r.order_id), {});

// ---- the id list that goes into PostgREST's in.(…) -------------------
check("ids are quoted for the filter", idList(["a1", "b2"]), '"a1","b2"');
check("…and an id that could change the query's meaning is refused",
  idList(['x","y', "ok-1"]), '"ok-1"');
check("an empty batch asks for nothing", idList([]), "");

console.log(`group-rows: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
