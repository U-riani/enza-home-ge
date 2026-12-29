import {
  compareSizes, isFilterableSize, resolveSizeName, sizeValue,
} from "@/lib/size-filter";
import { applyFacets, EMPTY_FACETS, sizesIn, type SizeLookup } from "@/lib/catalog";
import type { CardProduct } from "@/data/product-shape";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * MEASURED on the live shop, 2026-12-03: 3,288 visible products, **886 carry
 * a size**, spelled **160 different ways**. 588 of those products say a plain
 * pair (40 distinct values once normalised); the other 298 say „M", „Double",
 * „ერთადგილიანი", „36-38", „160" or a table's three millimetre dimensions.
 * These tests pin that split, because the whole value of the filter is that it
 * offers the first group and not the second.
 */

// ---- what IS a size -------------------------------------------------
check("a plain pair is itself", sizeValue("160x200"), "160x200");
check("leading zeros are dropped, so one bed is one chip",
  sizeValue("090x190"), sizeValue("90x190"));
check("a trailing სმ is not part of the value", sizeValue("90x150 სმ"), "90x150");
check("…nor is cm", sizeValue("90x150 cm"), "90x150");
check("a capital X is the same x", sizeValue("240X220"), "240x220");
check("spaces around the x are ignored", sizeValue("160 x 200"), "160x200");
/**
 * „ერთადგილიანი 090x190 სმ" and „90x190" are the same bed, and until they
 * collapsed the filter listed it twice with the products split between them.
 */
check("a verbose published label resolves to its pair",
  sizeValue("ერთადგილიანი 090x190 სმ"), "90x190");
check("…and meets the plain spelling of the same bed",
  sizeValue("ერთადგილიანი 090x190 სმ"), sizeValue("90x190"));

// ---- what is NOT ----------------------------------------------------
/**
 * 🔴 THE ONE THAT MATTERS. „900x900x1100" is a dining table in millimetres
 * and it CONTAINS „900x900". Mining the pair out of it would put a chip
 * called „900x900" in the size filter and file a table under it.
 */
check("a three-part dimension is refused, not mined", sizeValue("900x900x1100"), null);
check("…including one with units", sizeValue("1860x1080x380 მმ"), null);
check("two measurements in one cell are refused", sizeValue("50x60*60x100"), null);
check("…and so is a slashed pair of them", sizeValue("2200x950 / 2050x130"), null);
check("millimetres are furniture, never bedding", sizeValue("2300x980 მმ"), null);
check("a clothing letter is not a bed", sizeValue("XL"), null);
check("a bed WORD is not a measurement", sizeValue("ერთადგილიანი"), null);
check("…in English either", sizeValue("Double"), null);
check("a bare number is too ambiguous to tick", sizeValue("160"), null);
check("a shoe range is not a size here", sizeValue("36-38"), null);
check("nothing is nothing", sizeValue(""), null);
check("…and so is absent", sizeValue(null), null);
check("a number far too large for any bed or rug", sizeValue("1800x1000"), null);
check("isFilterableSize agrees with sizeValue",
  [isFilterableSize("160x200"), isFilterableSize("Double")], [true, false]);

// ---- the order the chips read in ------------------------------------
/**
 * Colours are listed commonest-first, because that answers „what does the
 * shop have". A size is a LOOKUP: somebody needs 160x200 and scans for it, so
 * the list runs small to large.
 */
check("sizes sort by width then height",
  ["180x200", "90x190", "160x200", "160x220"].sort(compareSizes),
  ["90x190", "160x200", "160x220", "180x200"]);

// ---- the facet over real-shaped products ----------------------------
const product = (sku: string) =>
  ({ sku, id: sku, name: sku, subtitle: "", features: [], badge: "", isNew: false,
     isFeatured: false, images: [], video: null, colors: [], category: "mattress",
     subcategories: [] }) as unknown as CardProduct;

const RAW: Record<string, string | null> = {
  a: "160x200",
  b: "ერთადგილიანი 090x190 სმ",   // the same bed as d, spelled verbosely
  c: "900x900x1100",               // a table: offered to nobody
  d: "90x190",
  e: null,                         // most of the shop
  f: "Double",
};
const items = Object.keys(RAW).map(product);
const sizeOf: SizeLookup = (sku) => RAW[sku] ?? null;

check("only the tickable sizes become chips, in size order",
  sizesIn(items, sizeOf), [{ value: "90x190", count: 2 }, { value: "160x200", count: 1 }]);
check("a product with no size is in no chip",
  sizesIn(items, sizeOf).reduce((n, z) => n + z.count, 0), 3);

const pick = (size: string[]) =>
  applyFacets(items, { ...EMPTY_FACETS, size }, undefined, undefined, sizeOf).map((p) => p.sku);

check("ticking a size keeps exactly its products", pick(["160x200"]), ["a"]);
/**
 * The point of normalising on both sides: „90x190" has to find the product
 * whose catalogue spelling is „ერთადგილიანი 090x190 სმ". Before this it
 * would have found only `d`.
 */
check("one chip finds both spellings of the same bed", pick(["90x190"]), ["b", "d"]);
check("two chips are an OR", pick(["90x190", "160x200"]), ["a", "b", "d"]);
check("no size ticked leaves the listing alone",
  applyFacets(items, EMPTY_FACETS, undefined, undefined, sizeOf).length, items.length);
/**
 * A size the shop does not have must empty the listing rather than be
 * ignored — an ignored filter shows the customer products they did not ask
 * for and looks like the filter is broken.
 */
check("a size nothing matches returns nothing", pick(["200x200"]), []);
/**
 * 🔴 WITHOUT A LOOKUP THE FACET MATCHES NOTHING, and that is deliberate: the
 * size lives in `dimensions`, which never reaches the browser, so a caller
 * that forgets to pass it gets an empty listing instead of a silently
 * unfiltered one.
 */
check("no lookup supplied means no match, not a free pass",
  applyFacets(items, { ...EMPTY_FACETS, size: ["160x200"] }).length, 0);

/**
 * 🔴 AN UNRECOGNISED SIZE MUST EMPTY THE LISTING, NOT OPEN IT.
 *
 * Found by exercising the real listing, not by a test: `?size=XL` and
 * `?size=900x900` were answering with the WHOLE category, because the parser
 * dropped the value it could not canonicalise and `size: []` means "no size
 * filter". The customer asked to narrow and got 94 products — which reads as
 * a broken filter, and is the one failure mode this facet exists to avoid.
 */
check("a value the catalogue does not use matches nothing",
  pick(["XL"]), []);
check("…and so does a three-part dimension typed into the address bar",
  pick(["900x900"]), []);

// ---- which source a product's size comes from -----------------------
/**
 * The product page prints `dimensions.size`, where a published „ზომა"
 * measurement wins over the ERP's one-line label. The filter has to agree
 * with the page or a chip opens a product that contradicts it, so the same
 * precedence is pinned here rather than left in a comment inside the database
 * reader.
 *
 * MEASURED 2026-12-03: 46 visible products carry a filterable size ONLY as
 * that attribute. Reading it on the listing path is what put them in a chip.
 */
check("the published measurement wins",
  resolveSizeName("ერთადგილიანი 90x190 სმ", "90x200"), "ერთადგილიანი 90x190 სმ");
check("…and the row's own size answers when there is none",
  resolveSizeName(null, "160x200"), "160x200");
check("a blank attribute is not an answer",
  resolveSizeName("   ", "160x200"), "160x200");
check("neither source means no size", resolveSizeName(null, null), null);
/**
 * The two sources meet in the filter only after `sizeValue`, so a verbose
 * published label and a plain column value land on the same chip.
 */
check("both sources normalise onto one chip",
  sizeValue(resolveSizeName("ერთადგილიანი 090x190 სმ", null)),
  sizeValue(resolveSizeName(null, "90x190")));

check("configured variant size wins over a legacy attribute",resolveSizeName("200x90", "220x100", true),"220x100");
check("manual override wins for an ungrouped product too",resolveSizeName("old size","new size",true),"new size");
check("group with no configured size falls back to published measurement",resolveSizeName("160x200","  ",true),"160x200");

console.log(`size-filter: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
