import { brandTermFor } from "@/lib/search-brand";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * COUNTED over the 3,204 visible products: `Enza Home` 1,009 · `Yataş
 * Bedding` 1,007 · `Yatas Bedding` 765 · `Yatas Enza` 282 · none 141.
 * A shopper typing the shop's own name used to get nothing at all.
 */
check("the shop's own name is a search for the shop's range",
  brandTermFor("ENZA")?.term, "enza");
check("…in Georgian too", brandTermFor("ენზა")?.term, "enza");
check("…and written out", brandTermFor("Enza Home")?.term, "enza");
check("…and the customer is told what was searched for",
  brandTermFor("enza")?.label, "Enza Home");

/** `Yataş` and `Yatas` are both in the data; the term stops before the ş. */
check("both spellings of the bedding brand are one search",
  [brandTermFor("yataş")?.term, brandTermFor("yatas")?.term], ["yata", "yata"]);
check("the sub-brand is its own answer", brandTermFor("bedding")?.term, "bedding");

check("a product question is NOT turned into a brand listing",
  brandTermFor("enza დივანი"), null);
check("…nor is an ordinary word", brandTermFor("დივანი"), null);
check("…nor a fragment short enough to be a typo", brandTermFor("enz"), null);
check("spacing and case do not matter",
  brandTermFor("  ENZA   HOME ")?.term, "enza");

console.log(`search-brand: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
