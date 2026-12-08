import {
  COLOUR_FAMILIES, colourFamily, colourFromName, colourHex,
} from "@/lib/colour-names";
import { applyFacets, colorsIn, EMPTY_FACETS } from "@/lib/catalog";
import type { CardProduct } from "@/data/product-shape";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * MEASURED on the live catalogue: 3,204 visible products — **600** have a
 * curated colour row and could be filtered by colour, **1,814 more carry a
 * colour NAME** that was never shown and never counted. This map understands
 * 2,173 of the 2,206 named ones (99%).
 */
check("the everyday names are understood",
  ["თეთრი", "შავი", "ბეჟი", "ლურჯი"].map((n) => colourFamily(n)),
  ["თეთრი", "შავი", "ბეჟი", "ლურჯი"]);
check("…and so are the ones no suffix rule would get right",
  [colourFamily("ვიზონი"), colourFamily("ეკრიუ"), colourFamily("ანტრაციტი")],
  ["ბეჟი", "თეთრი", "ნაცრისფერი"]);
/** One question, many spellings: this is what keeps the filter usable. */
check("every blue the catalogue spells is one chip",
  ["ლურჯი", "მუქი ლურჯი", "ინდიგო", "საქსონური ლურჯი", "ფირუზისფერი"]
    .map((n) => colourFamily(n)),
  ["ლურჯი", "ლურჯი", "ლურჯი", "ლურჯი", "ლურჯი"]);
check("a two-tone name is read by the colour the eye sees first",
  colourFamily("მუხისფერი / კრემისფერი"), "ყავისფერი");

/** A square of invented colour beside a sofa is worse than no square. */
check("„multicolour\" gets no swatch", colourHex("მრავალფერი"), null);
check("…nor does glass", colourHex("გამჭვირვალე მინა"), null);
check("…nor a word nobody mapped", colourHex("ჩემი საყვარელი ფერი"), null);
check("…and none of them is a family either",
  [colourFamily("უფერო"), colourFamily("ქამელეონი")], [null, null]);

check("…and an empty name becomes nothing", colourFromName(null), []);

// ---- the listing -----------------------------------------------------
const product = (sku: string, colours: { name: string; hex: string }[]) =>
  ({ sku, id: sku, name: sku, subtitle: "", features: [], badge: "", isNew: false,
     isFeatured: false, images: [], video: null, colors: colours, category: "soft",
     subcategories: [] }) as unknown as CardProduct;

const items = [
  product("a", [{ name: "მუქი ლურჯი", hex: "#123456" }]),
  product("b", [{ name: "ინდიგო", hex: "#223344" }]),
  product("c", [{ name: "თეთრი", hex: "#ffffff" }]),
  product("d", [{ name: "ლურჯი", hex: "#2f5fa8" }, { name: "ინდიგო", hex: "#223344" }]),
];
/**
 * The product page keeps the catalogue's own word; only the FILTER groups.
 * A customer looking at an indigo armchair should read „ინდიგო".
 */
check("a known name becomes a swatch under its own name",
  colourFromName("ინდიგო"), [{ name: "ინდიგო", hex: COLOUR_FAMILIES["ლურჯი"] }]);
check("…drawn in its family's colour",
  colourFromName("ხმელი ვარდის ფერი")[0].hex, COLOUR_FAMILIES["ვარდისფერი"]);
check("…while the filter still groups it",
  colorsIn([product("x", colourFromName("ინდიგო"))])[0].name, "ლურჯი");

const chips = colorsIn(items);
check("the three blues are one chip", chips[0], {
  name: "ლურჯი", hex: COLOUR_FAMILIES["ლურჯი"], count: 3,
});
check("…counted once per product, not once per name",
  chips.find((c) => c.name === "ლურჯი")?.count, 3);
check("a chip that says „ლურჯი\" finds every spelling of it",
  applyFacets(items, { ...EMPTY_FACETS, color: ["ლურჯი"] }).map((p) => p.sku),
  ["a", "b", "d"]);
check("…and leaves the others alone",
  applyFacets(items, { ...EMPTY_FACETS, color: ["თეთრი"] }).map((p) => p.sku), ["c"]);

console.log(`colours: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
