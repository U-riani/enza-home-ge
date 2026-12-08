import {
  buildTree, categoryBySlug, labelIn, routesIn, subcategoryIn, trailIn,
  type CategoryRow,
} from "@/lib/taxonomy-shape";
import { isProductImageKey, permissionForImageKey, readClientPayload } from "@/lib/upload-keys";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const row = (p: Partial<CategoryRow> & { id: string; slug: string; label_ka: string }): CategoryRow => ({
  parent_id: null, sort_order: 0, is_active: true, ...p,
});

const ROWS: CategoryRow[] = [
  row({ id: "1", slug: "soft", label_ka: "რბილი ავეჯი", sort_order: 10 }),
  row({ id: "2", slug: "dining", label_ka: "სასადილო", sort_order: 20 }),
  row({ id: "1a", slug: "sofa-3", label_ka: "3 ადგილიანი", parent_id: "1", sort_order: 10 }),
  row({ id: "1b", slug: "armchairs", label_ka: "სავარძელი", parent_id: "1", sort_order: 20 }),
  row({ id: "2a", slug: "tables", label_ka: "მაგიდა", parent_id: "2" }),
];

const TREE = buildTree(ROWS);

check("two top-level categories", TREE.map((c) => c.slug), ["soft", "dining"]);
check("sort_order decides the order, not the database's",
  buildTree([
    row({ id: "z", slug: "z", label_ka: "ბ", sort_order: 99 }),
    row({ id: "a", slug: "a", label_ka: "ა", sort_order: 1 }),
  ]).map((c) => c.slug), ["a", "z"]);
check("subcategories hang under their own parent",
  TREE[0].subcategories.map((s) => s.slug), ["sofa-3", "armchairs"]);
check("the label is the Georgian one", TREE[1].label, "სასადილო");

// --------------------------------------------------------------- hiding
const hidden = buildTree(ROWS.map((r) => (r.id === "1" ? { ...r, is_active: false } : r)));
check("a hidden category leaves the menu", hidden.map((c) => c.slug), ["dining"]);
/**
 * 🔴 And takes its children with it. A subcategory whose parent is hidden has
 * no heading to appear under and no parent route to live at, so leaving it in
 * the tree would put an orphan in the mega menu.
 */
check("…and its subcategories go with it",
  hidden.flatMap((c) => c.subcategories.map((s) => s.slug)), ["tables"]);
check("a hidden SUBcategory leaves on its own",
  buildTree(ROWS.map((r) => (r.id === "1a" ? { ...r, is_active: false } : r)))[0]
    .subcategories.map((s) => s.slug), ["armchairs"]);

// --------------------------------------------------------------- lookups
check("a known slug resolves", categoryBySlug(TREE, "soft")?.label, "რბილი ავეჯი");
check("an unknown one does not", categoryBySlug(TREE, "garden"), undefined);
check("no slug at all does not", categoryBySlug(TREE, undefined), undefined);
check("a subcategory is found inside its own category",
  subcategoryIn(TREE, "soft", "sofa-3")?.label, "3 ადგილიანი");
/**
 * The cross-category case is the one that matters: `tables` exists, but not
 * under `soft`, and `/products/soft/tables` must be a 404 rather than a page
 * listing the dining tables under the wrong heading.
 */
check("a subcategory of ANOTHER category is not found",
  subcategoryIn(TREE, "soft", "tables"), undefined);

check("the label of a category", labelIn(TREE, "soft"), "რბილი ავეჯი");
check("the label of a subcategory", labelIn(TREE, "soft", "sofa-3"), "3 ადგილიანი");
check("an unknown subcategory falls back to its category",
  labelIn(TREE, "soft", "nope"), "რბილი ავეჯი");
check("no category is the whole catalogue", labelIn(TREE), "ყველა პროდუქტი");

check("the trail for a subcategory",
  trailIn(TREE, "soft", "sofa-3").map((t) => t.label),
  ["პროდუქცია", "რბილი ავეჯი", "3 ადგილიანი"]);
check("the trail stops at an unknown category",
  trailIn(TREE, "garden").map((t) => t.label), ["პროდუქცია"]);

check("every route, root first",
  routesIn(TREE),
  [[], ["soft"], ["soft", "sofa-3"], ["soft", "armchairs"], ["dining"], ["dining", "tables"]]);

// ------------------------------------------------------- upload tickets
check("a product key is recognised", isProductImageKey("product.103523"), true);
check("an editorial slot is not a product key",
  isProductImageKey("page.about.banner"), false);
/**
 * A path separator in a key would let one ticket name a location the panel
 * never offered, so the shape is checked rather than the prefix alone.
 */
check("a key with a slash is refused", isProductImageKey("product.a/b"), false);
check("an empty sku is refused", isProductImageKey("product."), false);
check("a product photo needs catalogue.edit",
  permissionForImageKey("product.103523"), "catalogue.edit");
check("a banner needs settings.write",
  permissionForImageKey("page.about.banner"), "settings.write");
check("an unknown key gets the stricter answer, never the looser one",
  permissionForImageKey("whatever"), "settings.write");

check("the payload is read out of the body",
  readClientPayload({ payload: { clientPayload: "product.1" } }), "product.1");
check("a body with no payload reads as empty", readClientPayload({}), "");
check("a non-string payload reads as empty",
  readClientPayload({ payload: { clientPayload: { evil: true } } }), "");

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
