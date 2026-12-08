import {
  attributeEntries, profileAttributes, profileColumn, scriptOf,
} from "@/lib/erp/profile";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * Step 0 asks one question: can the ERP's content be shown to a Georgian
 * customer? That is mostly a question about the alphabet — Turkish uses six
 * letters nothing else here does, so a value carrying them is almost
 * certainly source text nobody translated.
 */
check("Georgian text is Georgian", scriptOf("ლურჯი"), "georgian");
check("a Latin colour name is Latin", scriptOf("BLUE"), "latin");
check("Turkish is caught by its own letters", scriptOf("Işıklı"), "turkish");
check("…including ğ", scriptOf("Yatağı"), "turkish");
check("…and Ş", scriptOf("ŞİLTE"), "turkish");
check("a size code is digits", scriptOf("070120"), "digits");
check("…and one with a separator is still not a word", scriptOf("070x120"), "latin");
check("Georgian with a Latin model name is mixed", scriptOf("PARMA დივანი"), "mixed");
check("empty is empty", scriptOf(""), "empty");
check("…and so is whitespace", scriptOf("   "), "empty");
check("…and null", scriptOf(null), "empty");
// the trap: ç ö ü are shared with German and French, so they alone do not
// prove Turkish — only the six letters nothing else uses do
check("ö alone is not called Turkish", scriptOf("Köln"), "latin");

// ---- the column profile ----------------------------------------------
const COLOURS = ["ლურჯი", "ლურჯი", "MAVI", "", null, "  ", "ლურჯი", "წითელი"];
const p = profileColumn(COLOURS);
check("rows are counted, including the empty ones", p.rows, 8);
check("…and only the filled ones count as filled", p.filled, 5);
check("coverage is one decimal, not a long float", p.coverage, 62.5);
check("distinct values are distinct", p.distinct, 3);
check("the commonest value comes first", p.top[0], { value: "ლურჯი", count: 3 });
check("the alphabet mix is reported",
  [p.byScript.georgian, p.byScript.latin, p.byScript.empty], [4, 1, 3]);
check("the longest value is measured", p.longest, "წითელი".length);
check("an empty column does not divide by zero", profileColumn([]).coverage, 0);
check("`top` is capped, because this is a report and not a dump",
  profileColumn(Array.from({ length: 50 }, (_, i) => `v${i}`), 5).top.length, 5);

// ---- the ERP's free-form attributes ----------------------------------
/**
 * The schema promises only that `attributes` is an array; the objects MAY
 * carry the fields, and the values MAY be null. So everything is skipped
 * rather than guessed at.
 */
check("a usable pair is taken",
  attributeEntries([{ attribute_name: "სიგრძე", attribute_value: "200" }]),
  [{ name: "სიგრძე", value: "200" }]);
check("a missing value is skipped",
  attributeEntries([{ attribute_name: "სიგრძე", attribute_value: null }]), []);
check("…so is a missing name",
  attributeEntries([{ attribute_value: "200" }]), []);
check("…and a blank one", attributeEntries([{ attribute_name: " ", attribute_value: "200" }]), []);
check("a non-array gives nothing", attributeEntries({ a: 1 }), []);
check("…and so does null", attributeEntries(null), []);
check("rubbish inside the array is stepped over, not thrown on",
  attributeEntries([null, 7, "x", { attribute_name: "ფერი", attribute_value: "ლურჯი" }]),
  [{ name: "ფერი", value: "ლურჯი" }]);

const ATTRS = profileAttributes([
  { attributes: [{ attribute_name: "ფერი", attribute_value: "ლურჯი" }] },
  { attributes: [{ attribute_name: "ფერი", attribute_value: "წითელი" },
                 { attribute_name: "Renk", attribute_value: "Mavi" }] },
  { attributes: [] },
]);
check("products carrying any attribute are counted", ATTRS.productsWithAny, 2);
check("…and every entry", ATTRS.totalEntries, 3);
check("the commonest name leads", ATTRS.names[0].name, "ფერი");
check("…with its alphabet, which is the whole point", ATTRS.names[0].script, "georgian");
check("a Turkish-looking name is reported as Latin unless it carries the letters",
  ATTRS.names[1].script, "latin");

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
