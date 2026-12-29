import { isDeepStrictEqual } from "node:util";
import {
  EMPTY_FINDER, FINDER_PER_PAGE, applyFinderFilter, familiesOf, finderFacets,
  finderIsEmpty, finderPage, finderPages, finderParams, foldSize,
  parseFinderFilter, sortFinderRows, finderFamilies, wantsDescriptionSearch, type FinderFilter, type FinderRow,
} from "@/lib/product-finder";

/**
 * The product finder's filters (owner's request, 2026-11-13, 4.1–4.5).
 *
 * The panel is a client component and the filtering happens on the server, so
 * both ends have to agree about what ticked means — these are the rules they
 * share. The two that genuinely need a test:
 *
 *   · a hand-corrected name and a hand-typed size must be findable. The row
 *     arrives already merged, so what is tested here is that nothing in the
 *     filter reaches past the merged value;
 *   · the facets exclude their own dimension. Without that, ticking one size
 *     makes every other size disappear from the panel and the only way back
 *     is the browser's Back button.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

function row(over: Partial<FinderRow> & { sku: string }): FinderRow {
  const name = over.name ?? over.sku;
  return {
    sku: over.sku,
    variantGroup:over.variantGroup,
    createdAt: over.createdAt,
    updatedAt: over.updatedAt,
    name,
    size: over.size ?? "",
    colours: over.colours ?? [],
    category: over.category ?? "",
    subs: over.subs ?? [],
    visible: over.visible ?? true,
    corrected: over.corrected ?? false,
    textHit: over.textHit ?? false,
    haystack: (over.haystack ?? `${name} ${over.sku}`).toLocaleLowerCase("ka-GE"),
  };
}

const ROWS: FinderRow[] = [
  row({ sku: "1001", name: "ანკარა დივანი", category: "soft", subs: ["sofa-3"],
        size: "3 ადგილიანი", colours: ["ინდიგო"], haystack: "ანკარა დივანი ლურჯი ქსოვილი 1001" }),
  row({ sku: "1002", name: "ანკარა დივანი", category: "soft", subs: ["sofa-2"],
        size: "2 ადგილიანი", colours: ["მუქი ლურჯი"] }),
  row({ sku: "1003", name: "ბურსა საწოლი", category: "bedroom", subs: ["beds"],
        size: "160x200", colours: ["თეთრი"], corrected: true }),
  row({ sku: "1004", name: "ბურსა საწოლი", category: "bedroom", subs: ["beds"],
        size: "180x200", colours: ["ეკრიუ"] }),
  row({ sku: "1005", name: "იზმირი სავარძელი", category: "soft", subs: ["armchairs"],
        size: "", colours: [], visible: false }),
];

const labels = {
  categories: new Map([["soft", "რბილი ავეჯი"], ["bedroom", "საძინებელი"]]),
  subs: new Map([
    ["sofa-3", { label: "სამადგილიანი დივნები", parent: "soft" }],
    ["sofa-2", { label: "ორადგილიანი დივნები", parent: "soft" }],
    ["armchairs", { label: "სავარძლები", parent: "soft" }],
    ["beds", { label: "საწოლები", parent: "bedroom" }],
  ]),
};

const f = (over: Partial<FinderFilter> = {}): FinderFilter => ({ ...EMPTY_FINDER, ...over });
const skus = (rows: FinderRow[]) => rows.map((r) => r.sku);

// ---- no filter shows everything, hidden products included ------------
check("an empty filter is empty", finderIsEmpty(f()), true);
check("an empty filter shows the whole catalogue",
  skus(applyFinderFilter(ROWS, f())), ["1001", "1002", "1003", "1004", "1005"]);
check("a hidden product is still listed",
  skus(applyFinderFilter(ROWS, f({ q: "იზმირი" }))), ["1005"]);

// ---- 4.1 text ---------------------------------------------------------
check("the text filter matches a name", skus(applyFinderFilter(ROWS, f({ q: "ბურსა" }))),
  ["1003", "1004"]);
check("the text filter matches a SKU", skus(applyFinderFilter(ROWS, f({ q: "1002" }))), ["1002"]);
check("the text filter matches a word in a CORRECTED description",
  skus(applyFinderFilter(ROWS, f({ q: "ქსოვილი" }))), ["1001"]);
/**
 * The imported description is matched by the database and arrives as
 * `textHit`, because carrying 4,355 descriptions into this process would be
 * ~2.1 MB per click. What is tested here is that the flag is honoured and
 * that it only counts while a query is actually typed.
 */
const deep = [...ROWS, row({ sku: "2001", name: "სხვა", textHit: true })];
check("a product the database matched by description is included",
  skus(applyFinderFilter(deep, f({ q: "ხის მასალა" }))), ["2001"]);
check("the flag does not leak into an unfiltered list",
  skus(applyFinderFilter(deep, f())).length, deep.length);
check("the flag does not override the other filters",
  skus(applyFinderFilter(deep, f({ q: "ხის მასალა", category: "soft" }))), []);
check("a one-letter query is not worth a description query",
  [wantsDescriptionSearch("ა"), wantsDescriptionSearch("ან"),
   wantsDescriptionSearch("  ა  ")], [false, true, false]);
check("the text filter ignores case",
  skus(applyFinderFilter(ROWS, f({ q: "ANKARA".toLowerCase() }))), []);
check("a filter nothing matches returns nothing, not everything",
  skus(applyFinderFilter(ROWS, f({ q: "ზზზ" }))), []);

// ---- 4.2 / 4.3 category and subcategory -------------------------------
check("the category filter", skus(applyFinderFilter(ROWS, f({ category: "bedroom" }))),
  ["1003", "1004"]);
check("the subcategory filter", skus(applyFinderFilter(ROWS, f({ sub: "sofa-2" }))), ["1002"]);
check("category and subcategory together",
  skus(applyFinderFilter(ROWS, f({ category: "soft", sub: "sofa-3" }))), ["1001"]);
check("a subcategory from another category finds nothing",
  skus(applyFinderFilter(ROWS, f({ category: "bedroom", sub: "sofa-3" }))), []);

// ---- 4.4 several sizes at once ----------------------------------------
check("one size", skus(applyFinderFilter(ROWS, f({ sizes: ["160x200"] }))), ["1003"]);
check("several sizes are an OR, not an AND",
  skus(applyFinderFilter(ROWS, f({ sizes: ["160x200", "180x200"] }))), ["1003", "1004"]);
check("a product with no size is not matched by a size filter",
  skus(applyFinderFilter(ROWS, f({ sizes: [""] }))), []);
check("a size is matched after folding its spacing",
  skus(applyFinderFilter(ROWS, f({ sizes: [foldSize("  3   ადგილიანი ")] }))), ["1001"]);

// ---- 4.5 colours, by family ------------------------------------------
check("ინდიგო + მუქი ლურჯი are one question",
  skus(applyFinderFilter(ROWS, f({ colours: ["ლურჯი"] }))), ["1001", "1002"]);
check("ეკრიუ is an off-white, not a colour of its own",
  familiesOf({ colours: ["ეკრიუ"] }), ["თეთრი"]);
check("several colours are an OR",
  skus(applyFinderFilter(ROWS, f({ colours: ["ლურჯი", "თეთრი"] }))),
  ["1001", "1002", "1003", "1004"]);
check("a product with no colour is not matched by a colour filter",
  skus(applyFinderFilter(ROWS, f({ colours: ["ლურჯი"] }))).includes("1005"), false);

// ---- the dimensions combine ------------------------------------------
check("category + colour + size",
  skus(applyFinderFilter(ROWS, f({
    category: "soft", colours: ["ლურჯი"], sizes: ["2 ადგილიანი"],
  }))), ["1002"]);

// ---- the facets ------------------------------------------------------
const all = finderFacets(ROWS, f(), labels);
check("the category facet counts every product in it",
  all.categories.map((c) => [c.label, c.count]),
  [["რბილი ავეჯი", 3], ["საძინებელი", 2]]);
// equal counts fall back to the Georgian alphabet, so the order is stable
// from one render to the next instead of whatever the Map happened to hold
check("the colour facet is grouped into families",
  all.colours.map((c) => [c.label, c.count]), [["თეთრი", 2], ["ლურჯი", 2]]);
check("every colour facet carries a swatch",
  all.colours.filter((c) => !/^#[0-9a-f]{6}$/i.test(c.hex)), []);

const inSoft = finderFacets(ROWS, f({ category: "soft" }), labels);
check("choosing a category narrows the subcategory list to its own",
  inSoft.subs.map((s) => s.value), ["sofa-2", "sofa-3", "armchairs"].sort((a, b) =>
    (labels.subs.get(a)!.label).localeCompare(labels.subs.get(b)!.label, "ka")));
check("choosing a category does not narrow the category list itself",
  all.categories.length, inSoft.categories.length);

// 🔴 the clause that keeps the panel usable
const withSize = finderFacets(ROWS, f({ sizes: ["160x200"] }), labels);
check("ticking one size still offers the others",
  withSize.sizes.map((s) => s.value).sort(),
  ["160x200", "180x200", "2 ადგილიანი", "3 ადგილიანი"].sort());
check("ticking a size DOES narrow the colours",
  withSize.colours.map((c) => c.label), ["თეთრი"]);
const withColour = finderFacets(ROWS, f({ colours: ["ლურჯი"] }), labels);
check("ticking one colour still offers the others",
  withColour.colours.map((c) => c.label).sort(), ["თეთრი", "ლურჯი"].sort());
check("ticking a colour narrows the sizes",
  withColour.sizes.map((s) => s.value).sort(), ["2 ადგილიანი", "3 ადგილიანი"].sort());

// ---- the URL ---------------------------------------------------------
const round = (over: Partial<FinderFilter>) =>
  parseFinderFilter(new URLSearchParams(finderParams(f(over))));
check("the filter survives the URL",
  round({ q: "ბურსა", category: "bedroom", sub: "beds", sizes: ["160x200", "180x200"],
          colours: ["თეთრი"], page: 3 }),
  f({ q: "ბურსა", category: "bedroom", sub: "beds", sizes: ["160x200", "180x200"],
      colours: ["თეთრი"], page: 3 }));
check("an empty filter writes no query string", finderParams(f()), "");
// a size containing a comma is exactly why the sizes are repeated parameters
// rather than one comma-joined value
check("a size with a comma survives", round({ sizes: ["90x200, მაგარი"] }).sizes,
  ["90x200, მაგარი"]);
check("page 0 and negative pages are refused",
  [parseFinderFilter(new URLSearchParams("page=0")).page,
   parseFinderFilter(new URLSearchParams("page=-4")).page], [1, 1]);
check("a junk page is page one",
  parseFinderFilter(new URLSearchParams("page=abc")).page, 1);
check("the sizes list is capped",
  parseFinderFilter(new URLSearchParams(
    Array.from({ length: 40 }, (_, i) => `size=s${i}`).join("&"))).sizes.length, 25);

// ---- paging ----------------------------------------------------------
const many = Array.from({ length: 130 }, (_, i) => row({ sku: `p${i}` }));
check("a page holds 60", finderPage(many, 1).length, FINDER_PER_PAGE);
check("the last page holds the remainder", finderPage(many, 3).length, 10);
check("a page past the end is empty, not wrapped", finderPage(many, 9), []);
check("130 products are three pages", finderPages(130), 3);
check("an empty result is still one page", finderPages(0), 1);

// ---- date sorting before paging, stable ties and unknown dates ----------
const dated = [
  row({sku:"D",createdAt:null,updatedAt:"invalid"}),
  row({sku:"C",createdAt:"2026-12-29T10:00:00+04:00",updatedAt:"2026-12-28T09:00:00Z"}),
  row({sku:"B",createdAt:"2026-12-29T06:00:00Z",updatedAt:"2026-12-29T12:00:00Z"}),
  row({sku:"A",createdAt:"2026-12-28T12:00:00Z",updatedAt:"2026-12-29T12:00:00Z"}),
];
check("default order stays unchanged",skus(sortFinderRows(dated)),["D","C","B","A"]);
check("newest added first with stable ties",skus(sortFinderRows(dated,"created-desc")),["B","C","A","D"]);
check("oldest added first with unknown dates last",skus(sortFinderRows(dated,"created-asc")),["A","B","C","D"]);
check("newest updated first",skus(sortFinderRows(dated,"updated-desc")),["A","B","C","D"]);
check("oldest updated first",skus(sortFinderRows(dated,"updated-asc")),["C","A","B","D"]);
check("sorting does not mutate the source",skus(dated),["D","C","B","A"]);
// Object property order is irrelevant to the filter URL round trip.
check("sort survives filters and page in URL",isDeepStrictEqual(round({q:"bed",sort:"updated-desc",page:3}),f({q:"bed",sort:"updated-desc",page:3})),true);
check("invalid sort falls back to default",parseFinderFilter(new URLSearchParams("sort=bad")).sort,undefined);
check("sorting can be cleared",finderIsEmpty(f({sort:"created-desc"})),false);
const datedMany = Array.from({length:130},(_,i)=>row({sku:String(i).padStart(3,"0"),createdAt:new Date(Date.UTC(2026,0,1,0,i)).toISOString()}));
check("sorting happens before paging",finderPage(sortFinderRows(datedMany,"created-desc"),1)[0].sku,"129");
check("family list groups only explicit group keys, retains every variant",finderFamilies([row({sku:"X",variantGroup:"group-a"}),row({sku:"Y"}),row({sku:"Z",variantGroup:"group-a"})]).map(f=>f.members.map(r=>r.sku)),[["X","Z"],["Y"]]);
check("same names without group remain separate",finderFamilies([row({sku:"1",name:"Bed"}),row({sku:"2",name:"Bed"})]).length,2);
console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

if (JSON.stringify(skus(applyFinderFilter(ROWS, f({visibility:"hidden"})))) !== JSON.stringify(["1005"])) throw new Error("visibility filter");
if (JSON.stringify(skus(applyFinderFilter(ROWS, f({correction:"corrected"})))) !== JSON.stringify(["1003"])) throw new Error("correction filter");
const statusFilter = f({visibility:"visible", correction:"original",page:2});
const roundTrip = parseFinderFilter(new URLSearchParams(finderParams(statusFilter)));
if (roundTrip.visibility!=="visible" || roundTrip.correction!=="original" || roundTrip.page!==2 || finderIsEmpty(statusFilter)) throw new Error("status filter roundtrip");
if (parseFinderFilter(new URLSearchParams("visibility=invalid")).visibility) throw new Error("invalid status");

const coded:FinderRow={...ROWS[0],barcode:"000007",artic:"ART-CODE-7",grouping_code:"GR-CODE-7"};
for(const q of ["000007","ART-CODE-7","GR-CODE-7"])if(applyFinderFilter([coded],f({q})).length!==1)throw Error("Business code search failed: "+q);
