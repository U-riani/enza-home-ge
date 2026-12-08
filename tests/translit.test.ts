import { georgianSpellings, looksLatin } from "@/lib/translit";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * The catalogue is Georgian and the search matches with ILIKE, so „დივანი"
 * found six products on 2026-10-22 and `divani` found none — as did `magida`,
 * `skami`, `matrasi`, `karada`, `satsoli` and `khalicha`, while all seven
 * Georgian spellings returned products.
 *
 * The words below are the ones a Georgian visitor actually types. Each must
 * appear in the shortlist; `t`, `k`, `p` and `ts` each stand for two Georgian
 * letters, so being SECOND is a pass — the caller tries them in order.
 */
const WORDS: [string, string][] = [
  ["divani", "დივანი"],
  ["magida", "მაგიდა"],
  ["skami", "სკამი"],
  ["matrasi", "მატრასი"],
  ["karada", "კარადა"],
  ["satsoli", "საწოლი"],
  ["sawoli", "საწოლი"],
  ["khalicha", "ხალიჩა"],
  ["savardzeli", "სავარძელი"],
  ["tumbo", "ტუმბო"],
];
for (const [latin, georgian] of WORDS) {
  const list = georgianSpellings(latin);
  const at = list.indexOf(georgian);
  check(`${latin} → ${georgian} is offered`, at >= 0, true);
  check(`…among the first two`, at >= 0 && at < 2, true);
}

// ---- what must NOT be transliterated ---------------------------------
check("a Georgian query is left alone", georgianSpellings("დივანი"), []);
check("…even mixed with Latin", georgianSpellings("divani დივანი"), []);
check("a SKU is not a word", georgianSpellings("1066800"), []);
check("…nor is a short fragment", georgianSpellings("di"), []);
check("an empty query gives nothing", georgianSpellings(""), []);
check("looksLatin agrees", [looksLatin("divani"), looksLatin("დივანი"), looksLatin("12"),
  looksLatin("ab")], [true, false, false, false]);

// ---- the shape of the answer -----------------------------------------
check("the shortlist stays short", georgianSpellings("matrasi").length <= 6, true);
check("…and never empty for a real word", georgianSpellings("divani").length > 0, true);
check("a word with no ambiguity has exactly one spelling",
  georgianSpellings("divani"), ["დივანი"]);
check("the first choice comes first",
  georgianSpellings("tumbo")[0], "თუმბო");
check("two words are transliterated as two words",
  georgianSpellings("divani magida")[0], "დივანი მაგიდა");
check("every spelling is Georgian, with nothing Latin left in it",
  georgianSpellings("khalicha").filter((s) => /[a-z]/i.test(s)), []);
check("a digit inside a word is dropped rather than invented",
  georgianSpellings("divani2").filter((s) => /\d/.test(s)), []);
check("the cap is honoured", georgianSpellings("tkptskh", 3).length <= 3, true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
