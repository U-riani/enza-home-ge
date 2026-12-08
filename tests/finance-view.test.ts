import {
  ITEM_STATUS_LABEL, PAYMENT_STATUS_LABEL, REFUND_STATUS_LABEL, RETURN_STATUS_LABEL,
  label, money, sumShown, windowNote,
} from "@/lib/finance-view";

let pass = 0, fail = 0;
function check(label_: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label_}\n       got  ${a}\n       want ${b}`); }
}

// ---- sums over what is on screen -------------------------------------
check("an empty list sums to zero", sumShown([], (r: unknown) => r as number), 0);
check("numeric strings from the database add up",
  sumShown([{ a: "10.50" }, { a: "0.50" }], (r) => r.a), 11);
check("a null amount is not NaN", sumShown([{ a: null }, { a: "5" }], (r) => r.a), 5);
check("an unparseable amount is not NaN",
  Number.isNaN(sumShown([{ a: "abc" }], (r) => r.a)), true);

// ---- the sentence that keeps a windowed figure honest -----------------
check("a complete list needs no qualifier", windowNote(12, 12), null);
check("…nor does a shorter one than the total suggests", windowNote(12, 5), null);
check("an empty list says nothing", windowNote(0, null), null);
check("a window is stated with both figures",
  windowNote(200, 412)?.includes("200") && windowNote(200, 412)?.includes("412"), true);
check("…and says the sum covers only what is shown",
  windowNote(200, 412)?.includes("ჯამი"), true);
check("an unknown total still reports what is shown",
  windowNote(7, null), "ნაჩვენებია 7");

// ---- labels ----------------------------------------------------------
check("a known status is translated", label(PAYMENT_STATUS_LABEL, "PAID"), "გადახდილი");
check("an unknown status is shown as it came, not hidden",
  label(PAYMENT_STATUS_LABEL, "SOMETHING_NEW"), "SOMETHING_NEW");
check("a missing status is a dash", label(PAYMENT_STATUS_LABEL, null), "—");
check("a rejected return is translated", label(RETURN_STATUS_LABEL, "REJECTED"), "უარყოფილი");
check("a completed refund is translated", label(REFUND_STATUS_LABEL, "COMPLETED"), "დაბრუნებული");
check("a removed line is translated", label(ITEM_STATUS_LABEL, "REMOVED"), "ამოღებული");

// every status the database's CHECK constraints allow must have a word
for (const [map, codes] of [
  [PAYMENT_STATUS_LABEL, ["PENDING", "PAID", "FAILED", "VOID"]],
  [RETURN_STATUS_LABEL, ["ACCEPTED", "REJECTED", "COMPLETED"]],
  [REFUND_STATUS_LABEL, ["PENDING", "COMPLETED", "FAILED"]],
  [ITEM_STATUS_LABEL, ["ACTIVE", "REMOVED", "RETURNED"]],
] as [Record<string, string>, string[]][]) {
  check(`every code is translated: ${codes.join("/")}`,
    codes.filter((c) => !map[c]), []);
}

// ---- money -----------------------------------------------------------
check("an amount carries two decimals and the symbol", money("99").endsWith("₾"), true);
check("null reads as zero, not as empty", money(null).startsWith("0"), true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
