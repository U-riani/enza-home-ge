import {
  EMPTY_FILTER, ORDERS_PER_PAGE, filterToParams, orderFilterFromParams,
  ordersCountQuery, ordersQuery,
} from "@/lib/orders-query";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}
const params = (s: string) => new URLSearchParams(s);

/**
 * THE PROBLEM THIS SOLVES: the screen read the newest 100 orders and drew the
 * first 30. An order older than that could not be reached at all, and there
 * was nothing to type „ENZ-10042" into.
 */
check("the first page asks for one page, newest first",
  ordersQuery(EMPTY_FILTER),
  `orders?select=*,order_items(*)&order=created_at.desc&limit=${ORDERS_PER_PAGE}&offset=0`);
check("…and the third page skips two of them",
  ordersQuery({ ...EMPTY_FILTER, page: 3 }).endsWith(`&offset=${ORDERS_PER_PAGE * 2}`), true);

check("a search looks in every field an order is known by",
  ordersQuery({ ...EMPTY_FILTER, q: "10042" }).includes(
    "or=(order_number.ilike.*10042*,phone.ilike.*10042*,contact_name.ilike.*10042*," +
    "email.ilike.*10042*,apex_order_number.ilike.*10042*)"), true);
check("a status narrows it", ordersQuery({ ...EMPTY_FILTER, status: "NEW" }).includes("&status=eq.NEW"), true);
check("…and both together", ordersQuery({ q: "ენზ", status: "COMPLETED", page: 1 }).includes("&status=eq.COMPLETED"), true);

/**
 * PostgREST reads `,` `(` `)` `.` and `*` inside `or=(…)` as syntax: a search
 * for „(555)" would be a DIFFERENT query, and a malformed one comes back as
 * "no orders", which is indistinguishable from an honest empty result.
 */
check("punctuation that would change the query's meaning is removed",
  ordersQuery({ ...EMPTY_FILTER, q: "(555) 12,34*" }).includes("ilike.*555%2012%2034*"), true);
check("…leaving only what was actually being searched for",
  ordersQuery({ ...EMPTY_FILTER, q: "(555),*" }).includes("order_number.ilike.*555*"), true);
check("…and the or-group still closes exactly once",
  (ordersQuery({ ...EMPTY_FILTER, q: "(555),*" }).match(/\)/g) ?? []).length, 2);
check("one character is not a search", ordersQuery({ ...EMPTY_FILTER, q: "5" }).includes("or=("), false);

check("the count asks the same question, without the rows",
  ordersCountQuery({ ...EMPTY_FILTER, status: "NEW" }), "orders?select=id&status=eq.NEW");

// ---- what the URL carries -------------------------------------------
check("an unknown status is ignored rather than sent to the database",
  orderFilterFromParams(params("status=DROP")).status, "ALL");
check("a page number is clamped", orderFilterFromParams(params("page=99999")).page, 400);
check("…and never below one", orderFilterFromParams(params("page=-3")).page, 1);
check("the toolbar writes only what is set",
  filterToParams({ q: "ენზ", status: "NEW", page: 2 }), "?q=%E1%83%94%E1%83%9C%E1%83%96&status=NEW&page=2");
check("…and an empty filter writes nothing", filterToParams(EMPTY_FILTER), "");

console.log(`orders-query: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
