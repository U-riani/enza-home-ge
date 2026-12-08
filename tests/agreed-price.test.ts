import {
  PRICE_MESSAGES, QUICK_REASONS, REASON_MIN, SHARP_DROP_PERCENT,
  composeReason, parseAgreedPrice, priceChange, priceWarning, reasonAcceptable,
} from "@/lib/agreed-price";
import { readFileSync } from "node:fs";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * The price a consultant agrees with a customer on one order line (owner's
 * request, 2026-11-21).
 *
 * The arithmetic and the refusals are tested here; the database's own guards
 * are asserted by reading the migration, which is the only way to check them
 * without a server — and worth doing, because two of them exist to close money
 * bugs that no form could have caught.
 */

// ------------------------------------------------------- what is not a price
check("a plain figure is a price", parseAgreedPrice("90"), 90);
check("a decimal point and a comma both work",
  [parseAgreedPrice("90.5"), parseAgreedPrice("90,5")], [90.5, 90.5]);
check("a pasted ₾ sign and spaces are tolerated",
  [parseAgreedPrice(" 1 299,50 ₾ "), parseAgreedPrice("1299.5")], [1299.5, 1299.5]);
check("more than two decimals are stored as the column stores them",
  parseAgreedPrice("90.456"), 90.46);
check("a number is accepted as a number", parseAgreedPrice(89.999), 90);

/**
 * 🔴 THE FOUR REQUIREMENT-4 CASES, and the two that sneak past a naive check:
 * `Number("")` is 0, not NaN, and `Number("1e999")` is Infinity, not NaN — so
 * an empty field and a pasted exponent would both have become „a price" under
 * a `Number.isNaN` test.
 */
check("0, a negative figure, an empty field and text are not prices",
  ["0", "0.00", "-5", "", "   ", "abc", "90ლ", null, undefined, NaN, Infinity]
    .map(parseAgreedPrice),
  [null, null, null, null, null, null, null, null, null, null, null]);
check("a figure beyond numeric(12,2) is refused here rather than by a 503",
  [parseAgreedPrice("1e999"), parseAgreedPrice("99999999999")], [null, null]);

// -------------------------------------------------------------- the figures
check("100 → 90 on two units is 20 ₾ off at 10%",
  priceChange(100, 90, 2),
  { effective: 90, lineTotal: 180, delta: 20, percent: 10, direction: "down" });
check("a price above the original is a negative discount, not an error",
  priceChange(100, 120, 1),
  { effective: 120, lineTotal: 120, delta: -20, percent: -20, direction: "up" });
check("the same price is no change",
  priceChange(100, 100, 3).direction, "same");
check("a line whose original is 0 has no percentage to report",
  priceChange(0, 50, 1).percent, null);
check("the money is rounded the way numeric(12,2) rounds it",
  priceChange(33.33, 11.11, 3),
  // 22.22/33.33 is 66.666…, so the percentage rounds up while the money does not
  { effective: 11.11, lineTotal: 33.33, delta: 66.66, percent: 66.67, direction: "down" });

// ------------------------------------------------------------- the warnings
check("an ordinary negotiation is not warned about", priceWarning(100, 90), null);
check("a price above the original is warned about",
  priceWarning(100, 101)?.level, "warn");
check(`a drop of ${SHARP_DROP_PERCENT}% or more is warned about`,
  [priceWarning(100, 61) === null, priceWarning(100, 60) === null,
   priceWarning(100, 10) === null],
  [true, false, false]);
check("the warning names the percentage, so a misplaced comma is obvious",
  priceWarning(100, 10)?.text.includes("90%"), true);

// --------------------------------------------------------------- the reason
check("a quick choice and a comment become one sentence",
  composeReason("შეთანხმებული ფასდაკლება", "კლიენტი დათო"),
  "შეთანხმებული ფასდაკლება — კლიენტი დათო");
check("a quick choice alone is enough",
  composeReason(QUICK_REASONS[0], ""), QUICK_REASONS[0]);
check("the database's floor is repeated here so the button can be disabled",
  [reasonAcceptable(""), reasonAcceptable("ოკ"), reasonAcceptable("ოკეი"), REASON_MIN],
  [false, false, true, 3]);
check("every quick reason clears that floor",
  QUICK_REASONS.every((r) => reasonAcceptable(r)), true);

// ------------------------------------------------- what the database enforces
const sql = readFileSync("supabase/migrations/0037_agreed_price.sql", "utf8");

check("the original price column is never written by this migration",
  /set[\s\S]{0,400}unit_price_at_purchase\s*=/.test(sql), false);

check("0 and a negative agreed price are refused by a constraint",
  sql.includes("check (agreed_unit_price is null or agreed_unit_price > 0)"), true);

/**
 * 🔴 THE INVARIANT THAT MAKES THE TOTAL TRUSTWORTHY. Five statements write
 * `line_total`; the constraint is what stops a sixth from being added that
 * forgets the agreed price, which would show up as an order whose lines do not
 * add up to its total.
 */
check("the line total is constrained to follow the effective price",
  sql.includes(
    "check (line_total = coalesce(agreed_unit_price, unit_price_at_purchase) * quantity)"),
  true);

check("a price with nobody's name on it cannot be stored",
  sql.includes("order_item_agreed_price_attributed"), true);

for (const guard of [
  "REASON_REQUIRED", "PRICE_INVALID", "ORDER_LOCKED", "ORDER_NOT_FOUND",
  "ITEM_NOT_IN_ORDER", "ITEM_NOT_ACTIVE", "PRICE_LOCKED_BY_RETURN", "NO_CHANGES",
]) {
  check(`set_order_item_price raises ${guard}`,
    new RegExp(`raise exception '${guard}'`).test(
      sql.slice(sql.indexOf("function public.set_order_item_price"),
                sql.indexOf("function public.clear_order_item_price"))),
    true);
}

check("the reset refuses a line that has no agreed price",
  sql.slice(sql.indexOf("function public.clear_order_item_price"))
     .includes("raise exception 'NO_AGREED_PRICE'"), true);

check("both functions write the change and the new total to the audit log",
  (sql.match(/insert into public\.audit_log/g) ?? []).length >= 6, true);

check("both are revoked from everyone but the service role",
  [sql.includes("revoke all on function public.set_order_item_price"),
   sql.includes("revoke all on function public.clear_order_item_price")],
  [true, true]);

check("every refusal the database can raise has a Georgian message",
  ["PRICE_INVALID", "PRICE_LOCKED_BY_RETURN", "ITEM_NOT_ACTIVE", "NO_AGREED_PRICE"]
    .every((k) => (PRICE_MESSAGES[k] ?? "").length > 10), true);

// --------------------------- the two functions this migration had to re-issue
/**
 * 🔴 BOTH ARE COPIES, AND A COPY IS A LIABILITY. `edit_order_items` (0016) and
 * `record_return` (0015) are re-created here with one expression changed each.
 * The first attempt at the second one was written from memory under the name
 * `create_return`, which does not exist in this schema — it would have created
 * a second, unused function and left the real one over-refunding every
 * negotiated line. This test diffs the two versions so a copy that drifts from
 * its original by anything other than the intended change fails here.
 */
function body(file: string, name: string): string {
  const src = readFileSync(file, "utf8");
  const start = src.indexOf(`create or replace function public.${name}(`);
  if (start === -1) throw new Error(`${name} not found in ${file}`);
  const end = src.indexOf("$$;", start) + 3;
  return src.slice(start, end);
}

function lineDiff(a: string, b: string): { removed: string[]; added: string[] } {
  const norm = (t: string) =>
    t.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("--") && !l.startsWith("*")
      && l !== "/**" && l !== "*/");
  const before = norm(a), after = norm(b);
  return {
    removed: before.filter((l) => !after.includes(l)),
    added: after.filter((l) => !before.includes(l)),
  };
}

{
  const d = lineDiff(
    body("supabase/migrations/0016_order_editing.sql", "edit_order_items"),
    body("supabase/migrations/0037_agreed_price.sql", "edit_order_items"));
  check("edit_order_items differs from 0016 only in how it prices a changed line",
    d,
    {
      removed: ["line_total = oi.unit_price_at_purchase * e.quantity,"],
      added: ["line_total = coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase) * e.quantity,"],
    });
}

{
  const d = lineDiff(
    body("supabase/migrations/0015_payments_returns_refunds.sql", "record_return"),
    body("supabase/migrations/0037_agreed_price.sql", "record_return"));
  check("record_return differs from 0015 only in how it prices a returned line",
    d,
    {
      removed: ["oi.unit_price_at_purchase, oi.unit_price_at_purchase * w.quantity"],
      added: [
        "coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase),",
        "coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase) * w.quantity",
      ],
    });
}

check("the migration re-issues record_return, not a function of its own invention",
  [sql.includes("create or replace function public.record_return("),
   /create or replace function public\.create_return\(/.test(sql)],
  [true, false]);

// ------------------------------------------------- the surfaces that show it
for (const [what, file, needle] of [
  ["the sales team's order card", "src/components/admin/OrderCard.tsx", "agreed_unit_price"],
  ["the positions screen", "src/app/admin/order-items/page.tsx", "agreed_unit_price"],
  ["the customer's own order", "src/components/account/OrderHistory.tsx", "agreed_unit_price"],
  ["the editor", "src/components/admin/OrderEditor.tsx", "action: \"price\""],
  ["the reset", "src/components/admin/OrderEditor.tsx", "action: \"price-reset\""],
] as const) {
  check(`${what} knows about the agreed price`,
    readFileSync(file, "utf8").includes(needle), true);
}

check("the export reads the view that carries the difference",
  readFileSync("src/lib/export-tables.ts", "utf8")
    .includes("v_order_items_priced?select=order_number"), true);

check("the customer's query asks for the agreed price",
  readFileSync("src/lib/orders-customer.ts", "utf8")
    .includes("unit_price_at_purchase,agreed_unit_price,line_total"), true);

console.log(`\nagreed-price: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
