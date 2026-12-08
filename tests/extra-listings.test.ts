/**
 * „დამატებითი კატეგორიები" on the shop (0039).
 *
 * The data here is the shape production actually holds: every one of the 368
 * memberships an owner added on 2026-11-27 names a SUBcategory, never a
 * top-level one, so the parent-page case is the one that has to work.
 */
import {
  extraMembers, isHomeMember, listingKey, mergeListingRows, type ExtraListingRow,
} from "@/lib/extra-listings";

let failed = 0;
const ok = (what: string, cond: boolean) => {
  if (!cond) { failed += 1; console.log(`FAIL  ${what}`); } else console.log(`ok    ${what}`);
};

// ------------------------------------------------------------- listingKey
ok("a category alone is its own key", listingKey("tables") === "tables");
ok("a subcategory is scoped to its parent", listingKey("tables", "coffee-tables") === "tables/coffee-tables");
ok("an empty sub is no sub", listingKey("tables", "") === "tables");
ok("a null sub is no sub", listingKey("tables", null) === "tables");
/**
 * The reason a bare sub slug can never be the key: `mirrors` exists under both
 * `dining` and `bedroom` in this catalogue, and `bookcases` under three parents.
 */
ok("the same sub slug under two parents is two keys",
  listingKey("dining", "mirrors") !== listingKey("bedroom", "mirrors"));

// ----------------------------------------------------------- extraMembers
/**
 * What `v_product_extra_listings` returns for one subcategory membership.
 *
 * The products are named by SLUG, the way the view publishes them and the way
 * `Product.id` holds them — see the regression block at the end of this file.
 */
const ROWS: ExtraListingRow[] = [
  // p1 was placed in tables/coffee-tables by hand → both pages
  { product_slug: "p1", category_slug: "tables", subcategory_slug: null },
  { product_slug: "p1", category_slug: "tables", subcategory_slug: "coffee-tables" },
  // p2 in tables/tv-stands
  { product_slug: "p2", category_slug: "tables", subcategory_slug: null },
  { product_slug: "p2", category_slug: "tables", subcategory_slug: "tv-stands" },
  // p3 in a top-level extra category
  { product_slug: "p3", category_slug: "accessories", subcategory_slug: null },
];

ok("the parent page gains both subcategory members",
  [...extraMembers(ROWS, "tables")].sort().join(",") === "p1,p2");
ok("the subcategory page gains only its own",
  [...extraMembers(ROWS, "tables", "coffee-tables")].join(",") === "p1");
ok("a sibling subcategory gains nothing of it",
  [...extraMembers(ROWS, "tables", "tv-stands")].join(",") === "p2");
ok("a top-level membership lands on its category page",
  [...extraMembers(ROWS, "accessories")].join(",") === "p3");
ok("a subcategory that nobody was added to stays empty",
  extraMembers(ROWS, "tables", "nested-tables").size === 0);
ok("another category is unaffected", extraMembers(ROWS, "bedroom").size === 0);
ok("the whole shop needs no memberships — every product is already in it",
  extraMembers(ROWS, undefined).size === 0);
ok("a view that could not be read means no extras, not a crash",
  extraMembers(null, "tables").size === 0 && extraMembers(undefined, "tables").size === 0);
ok("a row with no product is ignored",
  extraMembers([{ product_slug: "", category_slug: "tables", subcategory_slug: null }], "tables").size === 0);

// ------------------------------------------------------------ isHomeMember
const home = { category: "dining", subcategories: ["tables", "chairs-wood"] };
ok("its own category matches", isHomeMember(home, "dining"));
ok("its own subcategory matches", isHomeMember(home, "dining", "tables"));
ok("another category does not", !isHomeMember(home, "tables"));
ok("a subcategory it is not in does not", !isHomeMember(home, "dining", "mirrors"));
ok("no category asked means the whole shop", isHomeMember(home));
/**
 * 🔴 The predicate must NOT answer „yes" on the sub alone: a listing is always
 * asked for with its category, and matching the sub by itself would put a
 * `dining/mirrors` product on `/products/bedroom/mirrors`.
 */
ok("a sub alone is not a match without its category", !isHomeMember(home, "bedroom", "tables"));

// --------------------------------------------------------- mergeListingRows
type Row = { id: string; sku: string };
const homeRows: Row[] = [{ id: "b", sku: "2000" }, { id: "a", sku: "1000" }];
const extraRows: Row[] = [{ id: "c", sku: "1500" }, { id: "a", sku: "1000" }];
const merged = mergeListingRows(homeRows, extraRows);
ok("the two reads become one listing", merged.length === 3);
ok("a product in both reads is drawn once",
  merged.filter((r) => r.id === "a").length === 1);
ok("the order is sku, then id",
  merged.map((r) => r.sku).join(",") === "1000,1500,2000");
ok("nothing to merge changes nothing",
  mergeListingRows(homeRows, []).map((r) => r.id).join(",") === "a,b");
ok("an equal sku falls back to the id",
  mergeListingRows(
    [{ id: "z", sku: "7" }], [{ id: "y", sku: "7" }],
  ).map((r) => r.id).join(",") === "y,z");

// ------------------------------------------------- the two paths must agree
/**
 * The bug being fixed, as one assertion: the memoised path (a build) and the
 * narrow path (a request) must put the SAME products on the page, or an extra
 * category would appear on the shop only until the next deploy — or only
 * after it.
 */
const catalogue = [
  { id: "p1", sku: "100", category: "dining", subcategories: [] as string[] },
  { id: "p2", sku: "200", category: "soft", subcategories: [] as string[] },
  { id: "p9", sku: "900", category: "tables", subcategories: ["kitchen-tables"] },
];
const memoised = catalogue
  .filter((p) => isHomeMember(p, "tables") || extraMembers(ROWS, "tables").has(p.id))
  .map((p) => p.id).sort().join(",");
const narrow = mergeListingRows(
  catalogue.filter((p) => isHomeMember(p, "tables")),
  catalogue.filter((p) => extraMembers(ROWS, "tables").has(p.id)),
).map((p) => p.id).sort().join(",");
ok("both reads answer p1,p2,p9", memoised === "p1,p2,p9");
ok("the memoised and the narrow path agree", memoised === narrow);

/**
 * 🔴 THE BUG THIS FILE EXISTS FOR, as an assertion.
 *
 * A product has two identities: `products.id`, a uuid, and `products.slug`,
 * the /p/<slug> address — which is what `Product.id` holds. The first version
 * of this code took the uuid out of the view and compared it with
 * `Product.id`. Nothing errored, no read failed, and every listing stayed
 * exactly as empty as it had been; it was found by serving the built site and
 * counting the cards. So: what comes out of `extraMembers` must be the string
 * a `Product` is identified by.
 */
const REAL: ExtraListingRow[] = [{
  product_slug: "somni-sasadilo-magida-21710-1080027",
  category_slug: "tables",
  subcategory_slug: "dining-tables",
}];
const product = { id: "somni-sasadilo-magida-21710-1080027", sku: "1080027",
  category: "dining", subcategories: [] as string[] };
const onPage = extraMembers(REAL, "tables", "dining-tables");
ok("the membership is keyed by the slug, which is what Product.id holds",
  onPage.has(product.id));
ok("…so the listing picks the product up",
  [product].filter((p) => isHomeMember(p, "tables", "dining-tables") || onPage.has(p.id)).length === 1);
ok("a uuid would not have matched it — which is how this went unnoticed",
  !onPage.has("6149322a-9ab4-45ea-9de6-8387d372e4f0"));

console.log(failed === 0 ? "\nextra-listings: all checks passed" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
