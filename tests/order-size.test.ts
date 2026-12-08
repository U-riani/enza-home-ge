/**
 * Which size was bought (owner's request, 2026-12-02).
 *
 * The size family itself was already built: each size is its own product with
 * its own SKU, price and stock, tied to its siblings by `products.variant_group`
 * (0029), and the product page draws a „ზომა" row. Verified on production —
 * „SOVENE საწოლი თავსაყრდენით" offers 120x200, 140x200 and 180x200, each with
 * its own price.
 *
 * What was missing was the record of the choice: the basket, the checkout
 * summary and `order_items` all said the product's NAME, which carries the
 * size for a bed called „… 140x200" and not for a mattress called „მატრასი".
 */
import { readFileSync } from "node:fs";
import { sizeOptions, variantLabel } from "@/lib/variants";

let failed = 0;
const ok = (what: string, cond: boolean) => {
  if (!cond) { failed += 1; console.log(`FAIL  ${what}`); } else console.log(`ok    ${what}`);
};

// ------------------------------------------------------------ variantLabel
ok("a size alone", variantLabel({ size: "160x200" }) === "160x200");
ok("a colour alone", variantLabel({ colour: "ნაცრისფერი" }) === "ნაცრისფერი");
ok("both, in the order a customer reads them",
  variantLabel({ size: "160x200", colour: "ნაცრისფერი" }) === "160x200 · ნაცრისფერი");
/** Most of the catalogue has neither; the callers must draw nothing at all. */
ok("neither is an empty string, not a stray separator",
  variantLabel({}) === "" && variantLabel({ size: null, colour: null }) === "");
ok("whitespace is not a size", variantLabel({ size: "   " }) === "");
ok("a padded value is trimmed", variantLabel({ size: " 90x200 " }) === "90x200");
ok("a missing half leaves no separator",
  !variantLabel({ size: "90x200", colour: "" }).includes("·"));
/** An order row and a cart line have different field names for the same idea. */
ok("it reads an order row as happily as a cart line",
  variantLabel({ size: "60x120", colour: null }) === "60x120");

// -------------------------------------------------- the picker, unchanged
const family = [
  { sku: "14399906", slug: "sovene-140", size: "140x200" },
  { sku: "14398967", slug: "sovene-180", size: "180x200" },
  { sku: "14399923", slug: "sovene-120", size: "120x200" },
];
const opts = sizeOptions(family, "14399906");
ok("every size of the family is offered", opts.length === 3);
ok("…in size order", opts.map((o) => o.size).join(",") === "120x200,140x200,180x200");
ok("…with the one being viewed marked",
  opts.filter((o) => o.current).map((o) => o.sku).join() === "14399906");
ok("a product with no sibling offers no choice",
  sizeOptions([{ sku: "x", slug: "x", size: "90" }], "x").length === 0);
ok("a sibling with no size is not an option",
  sizeOptions([{ sku: "a", slug: "a", size: "90" }, { sku: "b", slug: "b", size: null }], "a")
    .length === 0);

// ------------------------------------------- what the database must promise
const sql = readFileSync("supabase/migrations/0041_order_size_at_purchase.sql", "utf8");
const statements = sql.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");

ok("the order line gains a size column",
  statements.includes("add column if not exists size_at_purchase text"));
ok("…filled as the line is created, so it is a snapshot and not a lookup",
  statements.includes("before insert on public.order_items"));
/**
 * 🔴 The hand-corrected size is what the shop showed, so it is what the order
 * must keep. Snapshotting `products.size` alone would record a size the
 * customer never saw.
 */
ok("…from the corrected size first, the imported one second",
  statements.includes("p.admin_overrides->'size'->>'value'")
  && statements.indexOf("p.admin_overrides->'size'->>'value'") < statements.indexOf("nullif(btrim(p.size)"));
ok("…and never from anything the browser sends",
  !/new\.size_at_purchase\s*:?=\s*.*p_items/.test(statements));
ok("an explicit value is left alone, so a corrected old line survives",
  statements.includes("if new.size_at_purchase is null"));
ok("the export view carries it too", statements.includes("oi.size_at_purchase"));
ok("…appended last, because a view may only gain columns at the end",
  statements.lastIndexOf("oi.size_at_purchase")
    > statements.lastIndexOf("oi.created_at"));
ok("no table is dropped", !/\bdrop\s+table\b/i.test(statements));

// --------------------------------------------- and the screens that show it
const surfaces: [string, string][] = [
  ["src/components/layout/CartDrawer.tsx", "product.dimensions.size"],
  ["src/app/[lang]/cart/page.tsx", "product.dimensions.size"],
  ["src/components/cart/CheckoutModal.tsx", "variantLabel("],
  ["src/components/admin/OrderCard.tsx", "variantLabel(i)"],
  ["src/components/account/OrderHistory.tsx", "variantLabel(i)"],
];
for (const [file, needle] of surfaces) {
  ok(`${file.split("/").pop()} shows which one was chosen`,
    readFileSync(file, "utf8").includes(needle));
}
for (const f of ["src/lib/orders-admin.ts", "src/lib/orders-customer.ts"]) {
  ok(`${f.split("/").pop()} carries the column`,
    readFileSync(f, "utf8").includes("size_at_purchase"));
}
ok("the order-lines export carries it",
  readFileSync("src/lib/export-tables.ts", "utf8").includes("size_at_purchase"));

console.log(failed === 0 ? "\norder-size: all checks passed" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
