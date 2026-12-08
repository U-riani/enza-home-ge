import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { EXPORTS, type ExportId } from "@/lib/export-tables";
import { NAV, ROLES, can, type Permission } from "@/lib/admin-roles";

/**
 * AN EXPORT MAY NEVER BE LOOSER THAN THE SCREEN IT COMES FROM.
 *
 * `/api/admin/export` serves eleven tables behind one route, and its
 * permission is read from the `EXPORTS` registry rather than written as a
 * literal — which is the one thing `tests/admin-guards.sh` cannot check for
 * itself. So it is checked here, table by table, against the permission the
 * screen that shows that table actually requires.
 *
 * Without this, a SALES account — narrowed on the owner's instruction to
 * orders and money — could have downloaded the whole product catalogue, the
 * customer list or the change journal through a route nobody thought of as a
 * screen.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/** The permission each admin screen refuses without, read off the file. */
function screenPermission(route: string): Permission | null {
  const file = join("src/app", route, "page.tsx");
  try {
    if (!statSync(file).isFile()) return null;
  } catch { return null; }
  const m = /!can\(who\.role,\s*"([a-z.]+)"\)/.exec(readFileSync(file, "utf8"));
  return m ? (m[1] as Permission) : null;
}

/** Which screen shows which exported table. */
const SCREEN: Record<ExportId, string> = {
  orders: "/admin/orders",
  "order-items": "/admin/order-items",
  requests: "/admin/requests",
  payments: "/admin/payments",
  returns: "/admin/returns",
  refunds: "/admin/refunds",
  customers: "/admin/customers",
  history: "/admin/history",
  products: "/admin/product-master",
  stock: "/admin/stock",
  coverage: "/admin/coverage",
};

const ids = Object.keys(EXPORTS) as ExportId[];
check("every export names the screen it comes from",
  ids.filter((id) => !SCREEN[id]), []);

for (const id of ids) {
  const screen = screenPermission(SCREEN[id]);
  check(`${id} is exported under the same permission as ${SCREEN[id]}`,
    EXPORTS[id].permission, screen);
}

// and stated as the rule it protects: nobody can download what they cannot open
for (const role of ROLES) {
  const downloadable = ids.filter((id) => can(role, EXPORTS[id].permission));
  const openable = ids.filter((id) => {
    const p = screenPermission(SCREEN[id]);
    return p !== null && can(role, p);
  });
  check(`${role} can download exactly the tables it can open`, downloadable, openable);
}

// the menu still reaches every screen an export belongs to
const menu = new Set(NAV.flatMap((g) => g.links.map(([href]) => href)));
check("every exported table has a screen in the menu",
  ids.filter((id) => !menu.has(SCREEN[id])), []);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
