import {
  formatDateTime, formatMoney, formatNumber, formatPrice, formatPriceFlat,
} from "@/lib/format";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const NBSP = " ";

/**
 * These functions exist because `toLocaleString("ka-GE")` cannot be used in
 * anything that hydrates: Node has full ICU and returns "2000", a browser
 * without the ka-GE locale returns "2,000", and React then reports a text
 * mismatch on every page that did it. So the test that matters most is that
 * the output never depends on the runtime's locale data.
 */
check("a thousands group is separated, and by a non-breaking space",
  formatNumber(2000), `2${NBSP}000`);
check("…which is not a comma", formatNumber(2000).includes(","), false);
check("…and not a plain space", formatNumber(2000).includes(" "), false);
check("under a thousand is untouched", formatNumber(999), "999");
check("exactly a thousand groups", formatNumber(1000), `1${NBSP}000`);
check("millions group twice", formatNumber(7201345), `7${NBSP}201${NBSP}345`);
check("zero is zero", formatNumber(0), "0");
check("a negative keeps its sign outside the grouping",
  formatNumber(-12345), `-12${NBSP}345`);
check("a fraction is rounded, never printed", formatNumber(2000.6), `2${NBSP}001`);

// the same output whatever the process locale claims to be
const previous = process.env.LANG;
process.env.LANG = "en_US.UTF-8";
check("the result does not depend on the environment's locale",
  formatNumber(2000), `2${NBSP}000`);
process.env.LANG = previous;

// ---- money -----------------------------------------------------------
check("money carries two decimals and the symbol", formatMoney(99), `99,00${" ₾"}`.trim());
check("…with grouping", formatMoney(2999.5), `2${NBSP}999,50 ₾`);
check("a numeric string from the database works", formatMoney("159.00"), "159,00 ₾");
check("null reads as zero rather than empty", formatMoney(null), "0,00 ₾");
check("undefined too", formatMoney(undefined), "0,00 ₾");
check("money and the price formatter agree", formatMoney(1234.5), formatPriceFlat(1234.5));
check("the decimal mark is a comma, as in Georgian",
  formatMoney(1).includes(","), true);
check("a half tetri rounds like money, not like text",
  formatPrice(0.005).minor, "01");

// ---- date and time ---------------------------------------------------
// 2026-10-16T09:30:00Z is 13:30 in Tbilisi (UTC+4)
check("a timestamp is written out in Tbilisi time",
  formatDateTime("2026-10-16T09:30:00.000Z"), "16.10.2026 13:30");
check("…and crossing midnight uses the Georgian day",
  formatDateTime("2026-10-16T21:30:00.000Z"), "17.10.2026 01:30");
check("single digits are padded", formatDateTime("2026-01-02T03:04:00.000Z"), "02.01.2026 07:04");
check("a missing timestamp is a dash, not 'Invalid Date'", formatDateTime(null), "—");
check("…and so is nonsense", formatDateTime("not a date"), "—");
check("an empty string is a dash", formatDateTime(""), "—");

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
