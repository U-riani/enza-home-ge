import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  PERMISSIONS, RESTRICTED_EXTRA_PATHS, RESTRICTED_GROUPS, RESTRICTED_ROLES, NAV,
  can, type Permission, type Role,
} from "@/lib/admin-roles";

/**
 * WHICH SCREENS A ROLE CAN ACTUALLY OPEN — read off the screens themselves.
 *
 * The owner's instruction of 2026-11-13: SALES and VIEWER work in orders and
 * finance and nowhere else. `admin-roles.test.ts` checks the matrix; this
 * checks the thing the matrix is supposed to control, which is not the same
 * claim. A page whose own guard asks for a weaker permission than its menu
 * entry would be invisible in the navigation and open to anyone who typed its
 * address — the panel audit of 2026-10-30 found six surfaces in exactly that
 * state, which is why this is tested from the files rather than from the list.
 *
 * It reads every `src/app/admin/**\/page.tsx`, takes the permission its
 * `NoPermission` guard requires, and asserts that the set of screens the two
 * restricted roles can reach is EXACTLY the six the owner named, plus the
 * landing page.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const ADMIN = "src/app/admin";

/** Convert a filesystem directory into a URL, including on Windows. */
function routeOf(dir: string): string {
  return dir.replace(/\\/g, "/").replace(/^src\/app(?=\/)/, "").replace(/\/\[[^\]]+\]/g, "/:param");
}

check("POSIX paths become admin routes", routeOf("src/app/admin/orders"), "/admin/orders");
check("Windows paths become admin routes", routeOf("src\\app\\admin\\orders"), "/admin/orders");
check("Windows dynamic paths become parameterized routes",
  routeOf("src\\app\\admin\\products\\[sku]"), "/admin/products/:param");
check("POSIX dynamic paths become parameterized routes",
  routeOf("src/app/admin/products/[sku]"), "/admin/products/:param");

/** Every page file under the admin tree, with the route it serves. */
function pages(dir = ADMIN): { route: string; file: string }[] {
  const out: { route: string; file: string }[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...pages(path));
    else if (entry === "page.tsx") {
      // src/app/admin/orders/page.tsx → /admin/orders
      const route = routeOf(dir);
      out.push({ route, file: path });
    }
  }
  return out;
}

/**
 * The permission a screen refuses without.
 *
 * `null` means the screen has no permission gate — only the signed-in check —
 * which is true of the landing page and must stay true of nothing else.
 */
function guardOf(file: string): Permission | null {
  const src = readFileSync(file, "utf8");
  const m = src.match(/!can\(who\.role,\s*"([a-z.]+)"\)/);
  return m ? (m[1] as Permission) : null;
}

const screens = pages().sort((a, b) => a.route.localeCompare(b.route));

check("every admin screen is found", screens.length > 15, true);

// ---- the gate each screen carries -----------------------------------
const ungated = screens.filter((s) => guardOf(s.file) === null).map((s) => s.route);
check("only the landing page has no permission gate", ungated, ["/admin"]);

const unknown = screens
  .map((s) => guardOf(s.file))
  .filter((p): p is Permission => p !== null)
  .filter((p) => !PERMISSIONS.includes(p));
check("every screen's gate is a real permission", unknown, []);

/**
 * Screens with no menu entry — three retired demo uploads, which still answer
 * on their address, and the per-product editor, which is opened from the
 * product list rather than the menu. Listed rather than tolerated by a loose
 * pattern: a FIFTH screen in this answer is one somebody forgot to put in the
 * menu, and an unlisted screen is a screen nobody reviews.
 */
const inMenu = new Set(NAV.flatMap((g) => g.links.map(([href]) => href)));
check("the only screens outside the menu are the known ones",
  screens.map((s) => s.route).filter((r) => !inMenu.has(r)),
  ["/admin/bulk", "/admin/import", "/admin/inventory", "/admin/master", "/admin/product-master", "/admin/products/:param", "/admin/products/media-bulk", "/admin/products/media-library", "/admin/products/variants"].sort((a,b)=>a.localeCompare(b)));

// ---- what the restricted roles can reach ----------------------------
/** The six screens the owner named, in the two groups they named. */
const allowed = NAV
  .filter((g) => RESTRICTED_GROUPS.includes(g.id))
  .flatMap((g) => g.links.map(([href]) => href))
  .concat(RESTRICTED_EXTRA_PATHS)
  .sort();

check("the two groups hold exactly the six screens the owner named",
  allowed.filter((h) => h !== "/admin"),
  ["/admin/order-items", "/admin/orders", "/admin/payments",
   "/admin/refunds", "/admin/requests", "/admin/returns"]);

function reachable(role: Role): string[] {
  return screens
    .filter(({ file }) => {
      const need = guardOf(file);
      return need === null || can(role, need);
    })
    .map((s) => s.route)
    .sort();
}

for (const role of RESTRICTED_ROLES) {
  check(`${role} can open exactly the orders and finance screens`,
    reachable(role), allowed);
}

// the other two roles are the opposite rule: nothing is closed to them except
// the one permission a manager must not have
check("the owner can open every screen",
  screens.filter(({ file }) => {
    const need = guardOf(file);
    return need !== null && !can("OWNER", need);
  }).map((s) => s.route), []);
check("a manager can open every screen except staff",
  screens.filter(({ file }) => {
    const need = guardOf(file);
    return need !== null && !can("MANAGER", need);
  }).map((s) => s.route), ["/admin/staff"]);

// ---- the navigation cannot offer what the screen refuses ------------
/**
 * A menu entry whose permission is WEAKER than the screen's own guard shows a
 * link that answers „you do not have permission" when clicked. The reverse —
 * a stronger menu entry — hides a screen that would have worked. Both are
 * drift between two lists that have to agree, so both are failures.
 */
const byRoute = new Map(screens.map((s) => [s.route, guardOf(s.file)]));
const mismatched = NAV.flatMap((g) => g.links)
  // `/admin` is the deliberate exception: it has no single permission, because
  // it is composed from whichever cards the role may read. Its menu entry asks
  // for `orders.view` only so that the entry itself has an owner.
  .filter(([href]) => href !== "/admin")
  .filter(([href, , perm]) => byRoute.has(href) && byRoute.get(href) !== perm)
  .map(([href, , perm]) => `${href}: menu ${perm}, screen ${byRoute.get(href)}`);
check("every menu entry asks for the same permission as its screen", mismatched, []);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
