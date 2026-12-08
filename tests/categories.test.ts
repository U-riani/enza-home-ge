import {
  categoryCanBecomeChild, categoryHolds, categoryTreeOrder, type CategoryRow,
} from "@/lib/category-shape";

/**
 * What the category screen believes about a row.
 *
 * Small on purpose: the move itself is `move_category` (0033) and is proved
 * against a real database by `supabase/checks/0033_apply_and_verify.py`,
 * because what it has to get right — the products following the category —
 * cannot be demonstrated without products.
 *
 * 🔴 WHAT THIS DOES GUARD. „How many products are inside this category" is
 * answered by two different columns depending on the level, and reading the
 * wrong one is not a cosmetic slip: `product_count` is zero on every
 * subcategory, and the delete guard used it, so a subcategory holding 606
 * products offered a working delete button that would have orphaned every one
 * of their slug references. One function answers it now, and this is the test
 * that keeps it answering correctly for both levels.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

function cat(over: Partial<CategoryRow> & { id: string }): CategoryRow {
  return {
    id: over.id,
    parent_id: over.parent_id ?? null,
    slug: over.slug ?? over.id,
    label_ka: over.label_ka ?? over.id,
    label_en: over.label_en ?? null,
    sort_order: over.sort_order ?? 10,
    is_active: over.is_active ?? true,
    is_system: over.is_system ?? false,
    parent_slug: over.parent_slug ?? null,
    parent_label: over.parent_label ?? null,
    child_count: over.child_count ?? 0,
    product_count: over.product_count ?? 0,
    import_count: over.import_count ?? 0,
    extra_count: over.extra_count ?? 0,
    member_count: over.member_count ?? 0,
  };
}

// ---- how many products are inside -----------------------------------
check("a top-level category counts what the site shows in it",
  categoryHolds(cat({ id: "textile", product_count: 1670, import_count: 1670 })), 1670);
check("a top-level category counts the import when it is larger",
  // a hand move can leave the spreadsheet pointing at more than the site shows
  categoryHolds(cat({ id: "soft", product_count: 423, import_count: 460 })), 460);
check("🔴 a subcategory counts its members, not its product_count",
  categoryHolds(cat({
    id: "bedding", parent_id: "textile", product_count: 0, member_count: 606,
  })), 606);
check("an empty subcategory holds nothing",
  categoryHolds(cat({ id: "new", parent_id: "textile" })), 0);
check("a subcategory ignores import_count, which is also zero on it",
  categoryHolds(cat({
    id: "beds", parent_id: "bedroom", member_count: 73, import_count: 0,
  })), 73);

// ---- what may become a child ----------------------------------------
check("a leaf category can be moved under another",
  categoryCanBecomeChild(cat({ id: "rugs" })), true);
check("a category with children must stay at the top level",
  categoryCanBecomeChild(cat({ id: "textile", child_count: 9 })), false);
check("a subcategory can be moved to another parent",
  categoryCanBecomeChild(cat({ id: "bedding", parent_id: "textile" })), true);

// ---- the order the screen draws -------------------------------------
const rows = [
  cat({ id: "textile", child_count: 2 }),
  cat({ id: "bedding", parent_id: "textile" }),
  cat({ id: "soft", child_count: 1 }),
  cat({ id: "towels", parent_id: "textile" }),
  cat({ id: "armchairs", parent_id: "soft" }),
  cat({ id: "rugs" }),
];
check("children follow their own parent",
  categoryTreeOrder(rows).map((r) => r.id),
  ["textile", "bedding", "towels", "soft", "armchairs", "rugs"]);
check("the input order of the rows is kept within a level",
  categoryTreeOrder([...rows].reverse()).map((r) => r.id),
  ["rugs", "soft", "armchairs", "textile", "towels", "bedding"]);
check("a child whose parent is missing is left out rather than drawn at the top",
  // the row would otherwise appear as if it were a top-level category
  categoryTreeOrder([cat({ id: "orphan", parent_id: "gone" }), cat({ id: "soft" })])
    .map((r) => r.id),
  ["soft"]);
check("an empty tree stays empty", categoryTreeOrder([]), []);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
