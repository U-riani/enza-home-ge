import { ALERT_THROTTLE_MINUTES, shouldNotify } from "@/lib/alert-rule";
import { isExpectedOrderError, refusalFor, ORDER_REFUSALS } from "@/lib/order-errors";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * A checkout that failed for a reason nothing recognised used to end as
 * „სცადეთ თავიდან" on the screen and a `console.error` in Vercel's live log
 * stream — which cannot be read after the fact. A sale lost at three in the
 * morning left no trace anywhere.
 *
 * The distinction below is what decides whether the owner is told, so it is
 * tested rather than described.
 */
check("an empty basket is an expected refusal",
  isExpectedOrderError("EMPTY_CART"), true);
check("…so is a basket with too many lines",
  isExpectedOrderError("TOO_MANY_ITEMS"), true);
check("…and an unorderable product",
  isExpectedOrderError("ITEM_NOT_ORDERABLE"), true);
/**
 * Losing the last unit between the basket and the transaction is ORDINARY
 * (§21) — it is named against the product, not mapped to a sentence, and it
 * must never raise an alarm.
 */
check("running out of stock is expected, not a failure",
  isExpectedOrderError("INSUFFICIENT_STOCK: 1066800 want 2 available 1"), true);
check("…and it has no canned wording of its own", refusalFor("INSUFFICIENT_STOCK: x"), null);

check("a broken function is NOT expected",
  isExpectedOrderError('function public.place_order(jsonb, jsonb, uuid) does not exist'), false);
check("…nor is a permission error",
  isExpectedOrderError("permission denied for table orders"), false);
check("…nor an unreachable database",
  isExpectedOrderError("fetch failed"), false);
check("…nor an empty message", isExpectedOrderError(""), false);
check("every refusal carries wording",
  Object.values(ORDER_REFUSALS).filter((v) => !v.trim()), []);
check("a refusal is found inside a longer message",
  refusalFor("ERROR: EMPTY_CART (P0001)"), ORDER_REFUSALS.EMPTY_CART);

// ---- one email per hour, every failure in the journal -----------------
const NOW = new Date("2026-10-23T12:00:00Z");
const ago = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();

check("the first failure is always worth an email", shouldNotify(null, NOW), true);
check("a second one a minute later is not", shouldNotify(ago(1), NOW), false);
check("…nor is one 59 minutes later", shouldNotify(ago(59), NOW), false);
check("an hour on, the alarm may ring again", shouldNotify(ago(60), NOW), true);
check("…and certainly a day later", shouldNotify(ago(1440), NOW), true);
check("the window is an hour", ALERT_THROTTLE_MINUTES, 60);
check("a custom window is honoured", shouldNotify(ago(5), NOW, 10), false);
check("…in both directions", shouldNotify(ago(11), NOW, 10), true);
// a database that is down fails every checkout; the journal keeps all of them
check("an unreadable timestamp does not silence the alarm",
  shouldNotify("not a date", NOW), true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
