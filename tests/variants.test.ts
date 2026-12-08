import { sizeOptions, sizeStem, suggestVariantGroups } from "@/lib/variants";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- the stem ---------------------------------------------------------
check("the product's own size comes out of its name",
  sizeStem("NOAH ზეწარი 100x200", "100x200"), "noah ზეწარი");
check("…and so does a sibling's, so they meet on one stem",
  sizeStem("NOAH ზეწარი 120x200", "120x200"), sizeStem("NOAH ზეწარი 100x200", "100x200"));
check("a size written with spaces around the x is still a size",
  sizeStem("მატრასი 070 x 120", ""), "მატრასი");
check("a name with no size survives whole",
  sizeStem("დივანი PARMA", ""), "დივანი parma");
check("a trailing comma left by the cut is not part of the stem",
  sizeStem("ბალიში, 50x70", "50x70"), "ბალიში");

/**
 * 🔴 THE ZERO-PADDING THAT TOOK A PRODUCT OUT OF ITS OWN FAMILY.
 *
 * Found on the live shop, 2026-12-02. The names are zero-padded („070x140")
 * and the sizes are not („70x140"), so the specific cut removed the inner
 * „70x140" and left the „0" behind: the stem became „… მატრასი 0",
 * which matched nothing, and MILKY COMFY POCKET was never proposed as a
 * family although both of its sizes were on the shop all along.
 */
check("a zero-padded name meets its unpadded sibling on one stem",
  sizeStem("MILKY COMFY POCKET ზამბარიანი მატრასი 070x140", "70x140"),
  sizeStem("MILKY COMFY POCKET ზამბარიანი მატრასი 60x120", "60x120"));
check("no stray digit is left where the padded size was",
  sizeStem("მატრასი 090x200", "90x200"), "მატრასი");
check("the padding is tolerated on the other side too",
  sizeStem("მატრასი 90x200", "090x200"), "მატრასი");
/**
 * The other half of the same fix: a size that is not a plain NNNxNNN pair
 * must still be cut as a literal. Stripping the generic token out of it
 * first would leave „ერთადგილიანი სმ" standing in the stem.
 */
check("a verbose published size is still cut whole",
  sizeStem("IONIC ENERGY PRO ერთადგილიანი 90x200 სმ", "ერთადგილიანი 90x200 სმ"),
  "ionic energy pro");

// ---- what may be suggested -------------------------------------------
/**
 * THE MEASUREMENT THIS GUARD COMES FROM: of the 70 name families in the live
 * catalogue only 31 have one product per size. „essentials ხელის პირსახოცი"
 * is six products ALL at 50x90 — a colour family, not a size family — and a
 * selector built on it would offer 50x90 six times.
 */
const CLEAN = [
  { sku: "A1", name: "NOAH ზეწარი 100x200", size: "100x200" },
  { sku: "A2", name: "NOAH ზეწარი 120x200", size: "120x200" },
];
check("a family with one product per size is offered",
  suggestVariantGroups(CLEAN).map((s) => s.members.length), [2]);
check("…under the name they share",
  suggestVariantGroups(CLEAN)[0]?.group, "noah ზეწარი");

const DIRTY = [
  { sku: "B1", name: "ESSENTIALS ხელის პირსახოცი 50x90", size: "50x90" },
  { sku: "B2", name: "ESSENTIALS ხელის პირსახოცი 50x90", size: "50x90" },
];
check("a family with a repeated size is NOT offered — something else splits it",
  suggestVariantGroups(DIRTY), []);
check("…and it does not drag a clean family down with it",
  suggestVariantGroups([...CLEAN, ...DIRTY]).length, 1);

check("a product with no size cannot be in a size family",
  suggestVariantGroups([CLEAN[0], { sku: "C1", name: "NOAH ზეწარი", size: "" }])
    .length, 0);
check("a lone product is not a family",
  suggestVariantGroups([CLEAN[0]]), []);
check("a name that is nothing but its size gives no stem to group on",
  suggestVariantGroups([
    { sku: "D1", name: "100x200", size: "100x200" },
    { sku: "D2", name: "120x200", size: "120x200" },
  ]), []);

// ---- what a product page offers --------------------------------------
const SIBLINGS = [
  { sku: "A2", slug: "noah-120", size: "120x200" },
  { sku: "A1", slug: "noah-100", size: "100x200" },
];
check("the sizes are offered in order, not in database order",
  sizeOptions(SIBLINGS, "A1").map((o) => o.size), ["100x200", "120x200"]);
check("the one being viewed is marked, not hidden",
  sizeOptions(SIBLINGS, "A1").map((o) => o.current), [true, false]);
check("each option carries its own page",
  sizeOptions(SIBLINGS, "A1")[1]?.slug, "noah-120");
/**
 * The empty state is the whole safety story of item 5: until a person groups
 * something, every product page must render exactly as it does today.
 */
check("a product alone in its group offers nothing at all",
  sizeOptions([SIBLINGS[0]], "A2"), []);
check("…and so does a group whose siblings have no size",
  sizeOptions([{ sku: "X", slug: "x", size: null }, { sku: "Y", slug: "y", size: "  " }], "X"), []);
check("a size duplicated inside a hand-made group is offered once",
  sizeOptions([
    { sku: "A1", slug: "a1", size: "100x200" },
    { sku: "A2", slug: "a2", size: "100x200" },
    { sku: "A3", slug: "a3", size: "120x200" },
  ], "A1").map((o) => o.size), ["100x200", "120x200"]);
check("…and the duplicate kept is the product being viewed, not the first row",
  sizeOptions([
    { sku: "A1", slug: "a1", size: "100x200" },
    { sku: "A2", slug: "a2", size: "100x200" },
    { sku: "A3", slug: "a3", size: "120x200" },
  ], "A2").filter((o) => o.current).map((o) => o.sku), ["A2"]);
check("…numerically, so 90 comes before 100",
  sizeOptions([
    { sku: "A1", slug: "a1", size: "100x200" },
    { sku: "A2", slug: "a2", size: "90x190" },
  ], "A1").map((o) => o.size), ["90x190", "100x200"]);

console.log(`variants: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
