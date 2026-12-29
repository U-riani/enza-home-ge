import {
  addressableSkus, axesKey, reachableFrom, variantAxes, variantCards, variantOrder, variantFactsOf, variantFallbackOptions,
  type VariantFacts,
} from "@/lib/variants";

/**
 * ONE CARD PER ITEM — and the proof that nothing falls off the shop.
 *
 * The owner asked for one card per item instead of one per size and colour
 * (2026-11-14). Collapsing hides members behind the product page, so the whole
 * feature rests on two claims, and these are them:
 *
 *   1. every product appears on exactly one card — its group's, or its own;
 *   2. every member the pickers can single out is REACHABLE from the card in
 *      at most two clicks.
 *
 * Both are checked exhaustively over the shapes this catalogue really has,
 * including the one that made the feature dangerous: measured 2026-11-14, 201
 * of 390 name-stem families hold two products with the same size AND the same
 * colour („NOAH ზეწარი 100x200" five times over), where a picker cannot tell
 * them apart.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

type Row = VariantFacts & { price: number | null };
const p = (
  sku: string, group: string | null, size: string, colour: string, price: number | null = 100,
): Row => ({ sku, slug: `s-${sku}`, group, size, colour, price });

const facts = (r: Row): VariantFacts => r;
/** the cheapest priced member represents the family */
const better = (a: Row, b: Row) =>
  (a.price === null ? 1 : 0) - (b.price === null ? 1 : 0)
  || (a.price ?? 0) - (b.price ?? 0)
  || a.sku.localeCompare(b.sku);

const cards = (rows: Row[]) => variantCards(rows, facts, better).map((r) => r.sku);

// ---- the basics ------------------------------------------------------
check("ungrouped products are all cards",
  cards([p("1", null, "", ""), p("2", "", "", ""), p("3", null, "50", "ლურჯი")]),
  ["1", "2", "3"]);

check("a size family collapses to one card",
  cards([p("1", "noah", "100x200", ""), p("2", "noah", "120x200", ""),
         p("3", "noah", "140x200", "")]),
  ["1"]);

check("a colour family collapses to one card",
  cards([p("1", "enric", "", "ლურჯი"), p("2", "enric", "", "ბეჟი")]),
  ["1"]);

check("the cheapest priced member is the card",
  cards([p("1", "noah", "100x200", "", 300), p("2", "noah", "120x200", "", 90),
         p("3", "noah", "140x200", "", 150)]),
  ["2"]);

check("an unpriced member is not chosen as the card while a priced one exists",
  cards([p("1", "noah", "100x200", "", null), p("2", "noah", "120x200", "", 400)]),
  ["2"]);

check("a family with no prices at all still has exactly one card",
  cards([p("1", "noah", "100x200", "", null), p("2", "noah", "120x200", "", null)]),
  ["1"]);

// ---- 🔴 the hazard: twins the pickers cannot tell apart ---------------
check("five products with the same size and no colour stay five cards",
  cards([p("1", "noah", "100x200", ""), p("2", "noah", "100x200", ""),
         p("3", "noah", "100x200", ""), p("4", "noah", "100x200", ""),
         p("5", "noah", "100x200", "")]),
  ["1", "2", "3", "4", "5"]);

check("a family mixing addressable members and twins keeps the twins",
  // 120x200 appears twice: the second one cannot be reached, so it keeps a card
  cards([p("1", "noah", "100x200", ""), p("2", "noah", "120x200", ""),
         p("3", "noah", "120x200", ""), p("4", "noah", "140x200", "")]),
  ["1", "3"]);

check("the same size in different colours is addressable",
  cards([p("1", "g", "100x200", "ლურჯი"), p("2", "g", "100x200", "ბეჟი"),
         p("3", "g", "120x200", "ლურჯი")]),
  ["1"]);

check("members with neither size nor colour are twins of each other",
  cards([p("1", "g", "", ""), p("2", "g", "", ""), p("3", "g", "", "")]),
  ["1", "2", "3"]);

/**
 * 🔴 THE COUNTER-EXAMPLE THAT BROKE THE FIRST RULE, from the real catalogue.
 *
 * „essentials სააბაზანო ჩუსტები ნაცრისფერი": sizes 36-38, 39-41 and one
 * product with NO size, all the same colour. The sizeless one has a unique
 * (size, colour) pair, so a uniqueness test called it addressable — but an
 * empty value is never a chip and the single shared colour is not a choice,
 * so nothing on the page led to it. It must keep its own card.
 */
check("a member with no size among sized siblings keeps its own card",
  cards([p("1", "x", "36-38", "ნაცრისფერი"), p("2", "x", "39-41", "ნაცრისფერი"),
         p("3", "x", "", "ნაცრისფერი")]),
  ["1", "3"]);
check("…and with two colours it becomes reachable again",
  // now the colour axis is a choice, so the sizeless member is one click away
  cards([p("1", "x", "36-38", "ნაცრისფერი"), p("2", "x", "39-41", "ნაცრისფერი"),
         p("3", "x", "", "ბეჟი")]),
  ["1"]);

// ---- 🔴 claim 1, exhaustively ----------------------------------------
/**
 * Over every shape below: the number of cards plus the number of members
 * hidden behind them must equal the number of products, and no sku may appear
 * twice. A hidden product is a product the shop cannot sell.
 */
const shapes: Row[][] = [
  [p("a1", "x", "50", ""), p("a2", "x", "60", ""), p("a3", "x", "70", "")],
  [p("b1", "x", "50", "ლურჯი"), p("b2", "x", "50", "ლურჯი")],
  [p("c1", "x", "", "ლურჯი"), p("c2", "x", "", "ბეჟი"), p("c3", "y", "", "ბეჟი")],
  [p("d1", "x", "M", "ბეჟი"), p("d2", "x", "XL", "ბეჟი"), p("d3", "x", "M", "შავი"),
   p("d4", "x", "XL", "შავი")],
  [p("e1", null, "", ""), p("e2", "x", "50", ""), p("e3", "x", "50", ""),
   p("e4", "x", "60", ""), p("e5", null, "", "ლურჯი")],
  [p("f1", "x", "50", "", null), p("f2", "x", "50", "", 10), p("f3", "x", "50", "", 20)],
  // the sizeless sibling, and a sparse grid
  [p("g1", "x", "36-38", "ნაცრისფერი"), p("g2", "x", "39-41", "ნაცრისფერი"),
   p("g3", "x", "", "ნაცრისფერი")],
  [p("h1", "x", "M", "ბეჟი"), p("h2", "x", "XL", "შავი"), p("h3", "x", "L", "ლურჯი")],
  [p("i1", "x", "", ""), p("i2", "x", "50", "ლურჯი")],
];
let broke = 0;
for (const rows of shapes) {
  const got = variantCards(rows, facts, better);
  if (new Set(got.map((r) => r.sku)).size !== got.length) broke++;
  // every product is either a card or sits in a group whose card is present
  for (const row of rows) {
    const onACard = got.some((g) => g.sku === row.sku)
      || got.some((g) => g.group && g.group === row.group);
    if (!onACard) broke++;
  }
}
check("🔴 no product is ever left off every card", broke, 0);

// ---- the axes --------------------------------------------------------
const axesOf = (rows: Row[], sku: string) => {
  const a = variantAxes(rows, sku);
  return {
    sizes: a.sizes.map((o) => `${o.value}${o.current ? "*" : ""}→${o.sku}`),
    colours: a.colours.map((o) => `${o.value}${o.current ? "*" : ""}→${o.sku}`),
  };
};

check("one value on an axis is not a choice",
  axesOf([p("1", "x", "50", "ლურჯი"), p("2", "x", "60", "ლურჯი")], "1"),
  { sizes: ["50*→1", "60→2"], colours: [] });

check("picking a size keeps the colour",
  axesOf([p("1", "x", "M", "ბეჟი"), p("2", "x", "XL", "ბეჟი"),
          p("3", "x", "M", "შავი"), p("4", "x", "XL", "შავი")], "3"),
  { sizes: ["M*→3", "XL→4"], colours: ["ბეჟი→1", "შავი*→3"] });

check("picking a colour keeps the size",
  axesOf([p("1", "x", "M", "ბეჟი"), p("2", "x", "XL", "ბეჟი"),
          p("3", "x", "M", "შავი"), p("4", "x", "XL", "შავი")], "2"),
  { sizes: ["M→1", "XL*→2"], colours: ["ბეჟი*→2", "შავი→4"] });

check("a combination that does not exist links to the nearest member of that colour",
  // no „შავი" in M, so the chip goes to the only შავი there is
  axesOf([p("1", "x", "M", "ბეჟი"), p("2", "x", "XL", "ბეჟი"), p("3", "x", "XL", "შავი")], "1"),
  { sizes: ["M*→1", "XL→2"], colours: ["ბეჟი*→1", "შავი→3"] });

check("the current product never links its own chip elsewhere",
  axesOf([p("1", "x", "50", ""), p("2", "x", "50", ""), p("3", "x", "60", "")], "2").sizes,
  ["50*→2", "60→3"]);

check("a product outside the family gets no axes",
  variantAxes([p("1", "x", "50", "")], "nope"), { sizes: [], colours: [] });

check("an empty value is never offered as an option",
  axesOf([p("1", "x", "", "ლურჯი"), p("2", "x", "60", "ლურჯი"),
          p("3", "x", "70", "ლურჯი")], "2").sizes,
  ["60*→2", "70→3"]);

// ---- 🔴 claim 2: every addressable member is reachable in ≤2 clicks ---
let unreachable: string[] = [];
for (const rows of shapes) {
  const byGroup = new Map<string, Row[]>();
  for (const r of rows) if (r.group) {
    byGroup.set(r.group, [...(byGroup.get(r.group) ?? []), r]);
  }
  for (const members of byGroup.values()) {
    const kept = new Set(variantCards(members, facts, better).map((r) => r.sku));
    const cardSku = members.slice().sort(better)[0].sku;
    const reach = reachableFrom(members, cardSku);
    // claim 1, stated over the real catalogue shapes: every member is either a
    // card of its own or reachable from the family's card
    for (const m of members) {
      if (!kept.has(m.sku) && !reach.has(m.sku)) unreachable.push(m.sku);
    }
    for (const target of members) {
      if (!reach.has(target.sku) || target.sku === cardSku || kept.has(target.sku)) continue;
      // one click on the target's colour, then one on its size (and the other
      // way round), starting from the card
      const walk = (first: "colours" | "sizes") => {
        const a = variantAxes(members, cardSku);
        const want = first === "colours" ? target.colour : target.size;
        const step = a[first].find((o) => o.value === want);
        if (!step) return false;
        if (step.sku === target.sku) return true;
        const b = variantAxes(members, step.sku);
        const second = first === "colours" ? "sizes" : "colours";
        const want2 = second === "sizes" ? target.size : target.colour;
        return b[second].some((o) => o.value === want2 && o.sku === target.sku);
      };
      if (!walk("colours") && !walk("sizes")) unreachable.push(target.sku);
    }
  }
}
check("🔴 every addressable member is reachable from its card", unreachable, []);

// ---- the shared ordering --------------------------------------------
check("members are walked in sku order everywhere",
  variantOrder([p("3", "x", "", ""), p("1", "x", "", ""), p("2", "x", "", "")])
    .map((r) => r.sku),
  ["1", "2", "3"]);
check("the axes key folds case and spacing",
  axesKey({ size: " 100X200 ", colour: "ლურჯი" }) === axesKey({ size: "100x200", colour: "ლურჯი" }),
  true);

const configured = [
  variantFactsOf({sku:"F1",id:"fortuna-1",variantGroup:"fortuna",dimensions:{size:"200x90"},sizeName:"200x90",colourName:"Blue"}),
  variantFactsOf({sku:"F2",id:"fortuna-2",variantGroup:"fortuna",dimensions:{size:"200x90"},sizeName:"220x100",colourName:"Grey"}),
];
check("configured sizes are independently selectable",variantAxes(configured,"F1").sizes.map(o=>[o.value,o.sku]),[["200x90","F1"],["220x100","F2"]]);
check("listing and detail use the same size even without dimensions",variantFactsOf({sku:"F2",id:"fortuna-2",variantGroup:"fortuna",sizeName:"220x100"}).size,"220x100");
check("legacy products keep their dimension fallback",variantFactsOf({sku:"L",id:"legacy",dimensions:{size:"160x200"}}).size,"160x200");
check("duplicate legacy configurations have explicit fallback links",variantFallbackOptions([p("A","g","M","Blue"),p("B","g","M","Blue")],"A").map(x=>x.sku),["A","B"]);
check("normal family has no fallback row",variantFallbackOptions([p("A","g","M","Blue"),p("B","g","L","Blue")],"A"),[]);
check("size fallback displays the actual alternate colour",variantAxes([p("A","g","M","Blue"),p("B","g","L","Grey")],"A").sizes.find(x=>x.sku==="B")?.otherValue,"Grey");
console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
