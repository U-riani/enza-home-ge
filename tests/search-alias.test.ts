import { aliasQueries, hasAlias, MAX_ALIAS_QUERIES } from "@/lib/search-alias";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * COUNTED IN THE LIVE CATALOGUE before these were written: „ტახტი" → 0
 * products, „დივან" → 74. „ლამპა" → 0, „სანათ" → 23. Every English word
 * → 0, because every product name is Georgian.
 */
check("the everyday word for a couch finds the ones we sell",
  aliasQueries("ტახტი"), ["დივან"]);
check("…and keeps the rest of what was asked for",
  aliasQueries("ტახტი ბეჟი"), ["დივან ბეჟი"]);
check("a shopper typing English is understood",
  [aliasQueries("sofa")[0], aliasQueries("mattress")[0], aliasQueries("towel")[0]],
  ["დივან", "მატრას", "პირსახოც"]);
check("…whatever the case", aliasQueries("SOFA"), ["დივან"]);
/**
 * The menu says „ტუმბო" and the product names say „თუმბო" — the same piece
 * of furniture, two spellings, and no customer can be expected to pick.
 */
check("both spellings of the bedside table reach the other one",
  [aliasQueries("ტუმბო")[0], aliasQueries("თუმბო")[0]], ["თუმბო", "ტუმბო"]);

check("a word the catalogue does use is left alone", aliasQueries("დივანი"), []);
check("…and so is anything unknown", aliasQueries("კოსმოსური ხომალდი"), []);
check("an empty query asks for nothing", aliasQueries("   "), []);
check("a sentence is not a search", aliasQueries("sofa bed table chair mirror"), []);
check("no more rewrites than a fallback can afford",
  aliasQueries("sofa table chair").length <= MAX_ALIAS_QUERIES, true);
check("a caller can ask whether it is worth trying",
  [hasAlias("ტახტი"), hasAlias("დივანი")], [true, false]);

console.log(`search-alias: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
