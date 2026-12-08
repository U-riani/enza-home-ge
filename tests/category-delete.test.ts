/**
 * Deleting a category, and where its products go (owner's request, 2026-12-02).
 *
 * The rule itself lives in SQL — `delete_category` (0040) does the whole thing
 * in one transaction, which is the only way the counts can be true. What is
 * testable here is the part the owner reads BEFORE clicking: the sentence that
 * says what is about to happen, and which rows refuse to be deleted at all.
 */
import { readFileSync } from "node:fs";
import {
  categoryDeleteEffect, categoryHolds, type CategoryRow,
} from "@/lib/category-shape";

let failed = 0;
const ok = (what: string, cond: boolean) => {
  if (!cond) { failed += 1; console.log(`FAIL  ${what}`); } else console.log(`ok    ${what}`);
};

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

// ------------------------------------------------- what the owner is told
const top = cat({ id: "tables", label_ka: "მაგიდა", product_count: 273, import_count: 27 });
ok("a top-level category says the products move to „სხვა“",
  categoryDeleteEffect(top).includes("273") && categoryDeleteEffect(top).includes("სხვა"));
/**
 * 🔴 `product_count` is zero on every subcategory — that is the column that
 * once let a subcategory holding 606 products offer a working delete button.
 * The sentence has to use the member count, and must NOT promise a move.
 */
const sub = cat({
  id: "beds", parent_id: "bedroom", parent_label: "საძინებელი", member_count: 606,
});
ok("a subcategory says the products stay in their parent",
  categoryDeleteEffect(sub).includes("606") && categoryDeleteEffect(sub).includes("საძინებელი"));
ok("…and never promises a move to „სხვა“",
  !categoryDeleteEffect(sub).includes("სხვა"));
ok("an empty category says so plainly",
  categoryDeleteEffect(cat({ id: "empty" })).startsWith("პროდუქტები არ არის"));
ok("the extra memberships are mentioned when there are any",
  categoryDeleteEffect(cat({ id: "x", extra_count: 12 })).includes("12"));
ok("…and not when there are none",
  !categoryDeleteEffect(cat({ id: "x" })).includes("დამატებითი"));
/** The import count can exceed what the site shows, after a hand move. */
ok("the larger of the two counts is the honest one",
  categoryDeleteEffect(cat({ id: "x", product_count: 2, import_count: 40 })).includes("40"));
ok("categoryHolds still answers per level",
  categoryHolds(top) === 273 && categoryHolds(sub) === 606);

// ----------------------------------------------- what the SQL must guarantee
const sql = readFileSync("supabase/migrations/0040_delete_category_into_other.sql", "utf8");
// Normalize line endings before checking SQL statements (Windows uses CRLF).
const statements = sql.split(/\r?\n/).filter((l) => !l.trimStart().startsWith("--")).join("\n");

ok("„სხვა“ is created, and only when it is not already there",
  statements.includes("where not exists (select 1 from public.product_categories"));
ok("…and it is marked as a system category",
  /set is_system = true/.test(statements));
/**
 * 🔴 IT IS CREATED HIDDEN AND REVEALS ITSELF WHEN IT HOLDS SOMETHING. A
 * visible category with no products is the bug reported on the same day — a
 * name in the menu whose page brings nothing — and a HIDDEN one holding
 * products would take those products off the shop. Both halves are required.
 */
ok("…and starts hidden, because an empty category in the menu is the other bug",
  statements.includes("       false\n where not exists (select 1 from public.product_categories"));
ok("…and becomes visible the moment a deletion puts products in it",
  statements.includes("if v_moved > 0 and not v_other.is_active then")
  && statements.includes("set is_active = true where id = v_other.id"));
ok("…and re-running the migration cannot hide one that already holds products",
  /is_active = exists \(/.test(statements));
ok("a system category refuses to be deleted", statements.includes("CATEGORY_IS_SYSTEM"));
ok("a category with children refuses", statements.includes("HAS_CHILDREN"));
ok("a missing „სხვა“ stops the deletion instead of losing products",
  statements.includes("FALLBACK_MISSING"));
/**
 * 🔴 BOTH category columns are rewritten. `products.category_id` is what the
 * spreadsheet said and `admin_category_id` is what a person chose; each one
 * carries `on delete restrict`, so a row still named by either cannot be
 * deleted at all.
 */
ok("the deletion rewrites the imported category", statements.includes("category_id = v_other.id"));
ok("…and the hand-chosen one", statements.includes("admin_category_id = v_other.id"));
ok("a subcategory's slug is removed from BOTH slug columns",
  statements.includes("set subcategory_slugs = array_remove")
  && statements.includes("admin_subcategory_slugs = case"));
ok("the extra memberships are removed, not left dangling",
  statements.includes("delete from public.product_extra_categories where category_id = p_category"));
ok("the row itself goes last, after everything that pointed at it",
  statements.indexOf("delete from public.product_categories")
    > statements.indexOf("delete from public.product_extra_categories"));
ok("it writes its own audit row", statements.includes("insert into public.audit_log"));
ok("the function is admin-only", statements.includes("revoke all on function public.delete_category"));
/** A top-level deletion must not leave slugs naming a level „სხვა" has not got. */
ok("the moved products lose subcategory slugs that no longer mean anything",
  statements.includes("admin_subcategory_slugs = '{}'::text[]"));

// ------------------------------------------- the panel is wired to all of it
const admin = readFileSync("src/lib/categories-admin.ts", "utf8");
ok("the panel deletes through the transaction, not by hand",
  admin.includes('rpcAdmin<DeleteResult>("delete_category"') && !admin.includes("deleteAdmin("));
for (const refusal of ["CATEGORY_IS_SYSTEM", "HAS_CHILDREN", "FALLBACK_MISSING", "CATEGORY_NOT_FOUND"]) {
  ok(`${refusal} is answered in the owner's words`, admin.includes(refusal));
}
const manager = readFileSync("src/components/admin/CategoryManager.tsx", "utf8");
ok("the confirmation says what will happen before it happens",
  manager.includes("categoryDeleteEffect(c)"));
ok("a system category offers no delete button",
  manager.includes("if (c.is_system) return"));
const route = readFileSync("src/app/api/admin/categories/route.ts", "utf8");
ok("the shop is refreshed after a category changes", route.includes("refreshStorefront()"));

console.log(failed === 0 ? "\ncategory-delete: all checks passed" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
