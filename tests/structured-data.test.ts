import {
  breadcrumbLd, graph, openingHours, organizationLd, storeLd, websiteLd,
} from "@/lib/structured-data";
import { STORES } from "@/data/site";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const SITE = "https://example.test";

// ---- the shop and the site ------------------------------------------
const org = organizationLd(SITE, "ენზა ჰოუმ საქართველო");
check("the organisation is identified by a stable id",
  org["@id"], "https://example.test/#organization");
/**
 * Nothing here may be invented. `sameAs` is the trap: the footer's social
 * links point at instagram.com and facebook.com THEMSELVES, not at Enza
 * Georgia's accounts, so publishing them would tell Google that someone
 * else's front page is this shop's profile. Same for a logo — the brand
 * assets are unauthorised (ASSETS.md).
 */
check("…and claims no social profiles it does not have", "sameAs" in org, false);
check("…and no logo it may not use", "logo" in org, false);

const site = websiteLd(SITE, "ენზა ჰოუმ საქართველო");
check("the site points back at the organisation",
  site.publisher["@id"], "https://example.test/#organization");
check("the search action targets the route that really answers",
  site.potentialAction.target.urlTemplate,
  "https://example.test/search?q={search_term_string}");

// ---- breadcrumbs ----------------------------------------------------
const crumbs = breadcrumbLd(SITE, [
  { label: "პროდუქცია", href: "/products" },
  { label: "ბალიში" },
]);
check("the trail starts at the home page",
  crumbs.itemListElement[0].name, "მთავარი");
check("…and positions run from 1",
  crumbs.itemListElement.map((i) => i.position), [1, 2, 3]);
check("relative links are made absolute",
  crumbs.itemListElement[1].item, "https://example.test/products");
check("the current page is listed but carries no link",
  "item" in crumbs.itemListElement[2], false);

// ---- a branch -------------------------------------------------------
/**
 * `/stores` carries one real branch and two slots whose address, phone and
 * hours all read „დასაზუსტებელია" until the franchise fills them in.
 * Publishing those would put "to be confirmed" into Google's map data.
 */
const real = STORES.filter((s) => !s.placeholder);
const slots = STORES.filter((s) => s.placeholder);
check("the data still has exactly one real branch", real.length, 1);
check("…and the placeholders are refused", slots.map((s) => storeLd(SITE, s)), [null, null]);

const store = storeLd(SITE, real[0])!;
check("the branch is a furniture store", store["@type"], "FurnitureStore");
check("…with its real address", store.address.streetAddress, real[0].address);
check("…in Georgia", store.address.addressCountry, "GE");
check("…and belongs to the organisation",
  store.parentOrganization["@id"], "https://example.test/#organization");

// ---- opening hours are parsed, never written out --------------------
check("a Monday-to-Sunday range", openingHours("ორშ.–კვ. 10:00–21:00"), "Mo-Su 10:00-21:00");
check("a hyphen reads the same as a dash", openingHours("ორშ.-პარ. 09:00-18:00"), "Mo-Fr 09:00-18:00");
check("one day stays one day", openingHours("შაბ. 11:00–16:00"), "Sa 11:00-16:00");
check("wording with no hours gives nothing, rather than a guess",
  openingHours("სამუშაო საათები დასაზუსტებელია"), null);
check("hours with no day give nothing either", openingHours("10:00–21:00"), null);

// ---- the graph ------------------------------------------------------
check("nulls are dropped rather than published",
  graph(org, null, site)["@graph"].length, 2);
check("the graph carries the context once",
  graph(org)["@context"], "https://schema.org");

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
