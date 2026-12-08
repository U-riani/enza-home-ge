import { planRows, planSizes } from "@/lib/erp/content-plan";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const OURS = [
  { sku: "A", apex_product_code: "erp-a", size: null },
  { sku: "B", apex_product_code: "erp-b", size: "160x200" },
  { sku: "C", apex_product_code: "erp-c", size: "200x220" },
  { sku: "D", apex_product_code: null, size: null },      // never linked
];

/**
 * Step 0's diagnostic decided the shape of this: of the ERP's four content
 * columns only `size` carries usable data (1,280 of 2,372 linked products,
 * 94 distinct, no Turkish), so this plans sizes and nothing else.
 */
const plan = planSizes(
  [
    { product_id: "erp-a", size: "140x190" },   // fills an empty field
    { product_id: "erp-b", size: "180x200" },   // replaces a different size
    { product_id: "erp-c", size: "200x220" },   // identical already
    { product_id: "erp-x", size: "090x200" },   // a product we never linked
    { product_id: "erp-a", size: "   " },       // the ERP had nothing to say
  ],
  OURS,
);

check("only linked products are considered", plan.considered, 4);
check("an empty field is filled", plan.fills, [{ sku: "A", from: null, to: "140x190" }]);
check("a different size is a change, and says what it replaces",
  plan.changes, [{ sku: "B", from: "160x200", to: "180x200" }]);
check("an identical size is left alone", plan.unchanged, 1);
check("a blank ERP value is not a change", plan.empty, 1);
check("a product we never linked is reported, not guessed at", plan.unlinked, 1);

// THE RULE §10 RESTS ON: the ERP does not decide what this shop sells
check("an unlinked ERP row never becomes a write",
  planRows(plan).some((r) => r.size === "090x200"), false);
check("the rows to write are the fills and the changes, nothing else",
  planRows(plan), [{ sku: "A", size: "140x190" }, { sku: "B", size: "180x200" }]);

// the decision the planner deliberately does NOT take
const cased = planSizes(
  [
    { product_id: "erp-a", size: "240X220" },
    { product_id: "erp-b", size: "240x220" },
  ],
  OURS,
);
check("two spellings of one shelf are counted as written", cased.distinct.asWritten, 2);
check("…and as one when folded, so the gap is visible",
  cased.distinct.caseFolded, 1);
check("…but nothing is rewritten: a size is an identifier",
  planRows(cased).map((r) => r.size), ["240X220", "240x220"]);

// an empty feed must be harmless
const nothing = planSizes([], OURS);
check("an empty feed plans no writes", planRows(nothing), []);
check("…and reports nothing considered", nothing.considered, 0);
check("a catalogue with no links plans nothing",
  planRows(planSizes([{ product_id: "erp-a", size: "x" }],
    [{ sku: "D", apex_product_code: null, size: null }])), []);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
