import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adminNavigation, activeAdminHref } from "@/lib/admin-navigation";
import { NAV, ROLES, can } from "@/lib/admin-roles";

// All roles get exactly the same visible links as before the UI redesign.
for (const role of ROLES) {
  const groups = adminNavigation(role);
  assert.deepEqual(groups.map((group) => group.id), NAV.filter((group) =>
    group.links.some(([, , permission]) => can(role, permission))).map((group) => group.id));
  assert.deepEqual(groups.flatMap((group) => group.links), NAV.flatMap((group) =>
    group.links.filter(([, , permission]) => can(role, permission))
      .map(([href, label]) => ({ href, label }))));
  assert.ok(groups.every((group) => group.links.length > 0));
}
const owner = adminNavigation("OWNER");
const sales = adminNavigation("SALES");
assert.equal(owner.length, 5);
assert.deepEqual(sales.map((group) => group.id), ["orders", "finance", "other"]);
assert.equal(activeAdminHref("/admin", owner), "/admin");
assert.equal(activeAdminHref("/admin/", owner), "/admin");
assert.equal(activeAdminHref("/admin/products/variants", owner), "/admin/products");
assert.equal(activeAdminHref("/admin/products/ABC", owner), "/admin/products");
assert.equal(activeAdminHref("/admin/product-master", owner), null);
assert.equal(owner.find(g=>g.id==="catalogue")?.links.filter(l=>["/admin/products","/admin/product-master","/admin/bulk","/admin/products/variants"].includes(l.href)).length,1);
assert.equal(activeAdminHref("/admin/products-extra", owner), null);
assert.equal(activeAdminHref("/admin/staff", sales), null);
assert.equal(activeAdminHref("/admin/unknown", owner), null);

const layout = readFileSync("src/app/admin/layout.tsx", "utf8");
const nav = readFileSync("src/components/admin/AdminNavigation.tsx", "utf8");
assert.match(layout, /adminNavigation\(who.role\)/);
assert.match(layout, /<AdminNavigation groups=\{groups\}/);
assert.match(nav, /aria-expanded=\{expanded\}/);
assert.match(nav, /aria-controls=\{panelId\}/);
assert.match(nav, /aria-current=\{current \? "page" : undefined\}/);
assert.match(nav, /hidden=\{!expanded\}/);
assert.match(nav, /addEventListener\("pointerdown", outside\)/);
assert.match(nav, /event.key !== "Escape"/);
assert.match(nav, /triggerRefs.current\[opened\]\?\.focus\(\)/);
// The menu and account controls share one sticky header. The notice scrolls away.
const header = layout.match(/<header\b[\s\S]*?<\/header>/)?.[0] ?? "";
assert.match(header, /className="sticky top-0 z-30\b/);
assert.match(header, /<AdminNavigation groups=\{groups\}/);
assert.match(header, /who.staff.full_name/);
assert.match(header, /<SignOut label=/);
assert.doesNotMatch(header, /ენზა ჰოუმი — მონაცემთა მართვა|შიდა ინსტრუმენტი — არ არის საჯარო საიტის ნაწილი/);
assert.doesNotMatch(header, /⚠︎/);
assert.equal((layout.match(/<AdminNavigation\b/g) ?? []).length, 1);
console.log("admin navigation: roles, active paths, disclosure wiring and sticky header passed");
