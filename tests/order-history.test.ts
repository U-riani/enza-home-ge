import { ORDER_STATUSES } from "@/lib/order-types";
import {
  CUSTOMER_STATUS_LABEL, UNLABELLED, customerStatus, isClosed,
} from "@/lib/order-status-customer";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * A customer may now read their own orders (§35, §36) — the database allowed
 * it on day one (`orders_own_select`), nothing ever asked.
 *
 * The admin labels could not be reused: they name APEX, the owner's ERP, which
 * is both jargon and an internal detail on a customer's screen.
 */
check("every status the database accepts has a customer wording", UNLABELLED, []);
check("…and there are no labels for statuses that cannot occur",
  Object.keys(CUSTOMER_STATUS_LABEL).filter(
    (k) => !ORDER_STATUSES.includes(k as never)), []);

const joined = Object.values(CUSTOMER_STATUS_LABEL).join(" ");
check("no customer ever reads the ERP's name", /APEX/i.test(joined), false);
check("…nor an English status code", /[A-Z]{3,}/.test(joined), false);

check("a fresh order reads as received", customerStatus("NEW"), "მიღებულია");
check("the ERP check reads as being processed",
  customerStatus("PENDING_APEX_CHECK"), "მუშავდება");
check("…and so does being ready for it, because it is the same thing to a customer",
  customerStatus("READY_FOR_APEX"), "მუშავდება");
check("an order the sales team created in the ERP is confirmed",
  customerStatus("CREATED_IN_APEX"), "დადასტურებულია");

// an unknown code is shown rather than swallowed: a status can only appear
// through a migration, and a blank badge would hide it
check("an unknown status falls back to its code", customerStatus("WHAT"), "WHAT");

// ---- which orders are still live ------------------------------------
check("a finished order is closed", isClosed("COMPLETED"), true);
check("a cancelled one too", isClosed("CANCELLED"), true);
check("a refunded one too", isClosed("REFUNDED"), true);
check("a partial refund is NOT closed — something is still open",
  isClosed("PARTIALLY_REFUNDED"), false);
check("…and neither is a partial cancellation",
  isClosed("PARTIALLY_CANCELLED"), false);
check("an order being processed is live", isClosed("PROCESSING"), false);
check("an unknown status is treated as live, not quietly greyed out",
  isClosed("WHAT"), false);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
