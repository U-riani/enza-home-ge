import {
  NAV, PERMISSIONS, PERMISSION_LABEL, ROLES, ROLE_LABEL, ROLE_NOTE, ROLE_PERMISSIONS,
  can, type Permission,
} from "@/lib/admin-roles";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- the matrix, stated as the rules it is meant to encode -----------
check("the owner has everything",
  PERMISSIONS.filter((p) => !can("OWNER", p)), []);
check("a manager has everything except handing out permissions",
  PERMISSIONS.filter((p) => !can("MANAGER", p)), ["staff.manage"]);
check("only the owner may manage staff",
  ROLES.filter((r) => can(r, "staff.manage")), ["OWNER"]);

/**
 * THE OWNER'S RULE, 2026-11-13: SALES and VIEWER work in orders and finance
 * and nowhere else.
 *
 * Stated as the whole set rather than as a list of things they cannot do,
 * because a list of prohibitions is a list that a new permission is not on.
 * `tests/role-reach.test.ts` then proves the same rule against the screens
 * themselves, which is the claim that actually protects the panel.
 */
const ORDERS_AND_MONEY: Permission[] = [
  "orders.view", "orders.write",
  "requests.view", "requests.write",
  "finance.view", "finance.write",
];
check("sales holds nothing outside orders and money",
  PERMISSIONS.filter((p) => can("SALES", p) && !ORDERS_AND_MONEY.includes(p)), []);
check("sales holds all of orders and money",
  ORDERS_AND_MONEY.filter((p) => !can("SALES", p)), []);
check("a viewer holds nothing outside orders and money",
  PERMISSIONS.filter((p) => can("VIEWER", p) && !ORDERS_AND_MONEY.includes(p)), []);

// the three the owner named explicitly, spelled out so a refactor that
// widens the set above still fails on them
check("sales cannot open the catalogue", can("SALES", "catalogue.view"), false);
check("sales cannot read the price list", can("SALES", "pricing.view"), false);
check("sales cannot see the warehouse", can("SALES", "stock.view"), false);
check("sales cannot open the customer directory", can("SALES", "customers.view"), false);
check("sales cannot read the whole change journal", can("SALES", "history.view"), false);
// §33 is explicit that a manual stock correction needs an authorised role
check("sales cannot correct stock by hand (§33)", can("SALES", "stock.adjust"), false);
check("sales cannot publish a price list", can("SALES", "pricing.publish"), false);
check("sales cannot run the APEX sync", can("SALES", "stock.sync"), false);
check("sales cannot import the catalogue", can("SALES", "catalogue.import"), false);
check("sales cannot change settings", can("SALES", "settings.write"), false);
check("sales cannot change promotions", can("SALES", "promotions.write"), false);
// …but a salesperson must still be able to do the sales job
check("sales can work an order", can("SALES", "orders.write"), true);
check("sales can work a request", can("SALES", "requests.write"), true);
check("sales can record a payment or a refund", can("SALES", "finance.write"), true);

check("a viewer writes nothing",
  PERMISSIONS.filter((p) =>
    can("VIEWER", p) && /\.(write|publish|adjust|sync|import|manage)$/.test(p)), []);
check("a viewer can still read orders", can("VIEWER", "orders.view"), true);
check("a viewer can still read the money screens", can("VIEWER", "finance.view"), true);

// Only the two full roles may read the things the restricted pair lost. A
// permission that ends up with nobody is caught further down; this catches
// one that quietly lands back on SALES or VIEWER.
for (const p of ["catalogue.view", "pricing.view", "stock.view", "customers.view",
                 "history.view", "integrations.view", "promotions.view"] as Permission[]) {
  check(`${p} belongs to the owner and the manager only`,
    ROLES.filter((r) => can(r, p)), ["OWNER", "MANAGER"]);
}

// ---- the locked state ------------------------------------------------
check("nobody signed in can do anything",
  PERMISSIONS.filter((p) => can(null, p)), []);

// ---- the matrix cannot drift out of shape ----------------------------
for (const role of ROLES) {
  check(`${role} holds only real permissions`,
    ROLE_PERMISSIONS[role].filter((p) => !PERMISSIONS.includes(p)), []);
  check(`${role} has a label and a note`,
    Boolean(ROLE_LABEL[role] && ROLE_NOTE[role]), true);
}
check("every permission is explained in Georgian",
  PERMISSIONS.filter((p) => !PERMISSION_LABEL[p]), []);
check("no permission belongs to nobody",
  PERMISSIONS.filter((p) => !ROLES.some((r) => can(r, p))), []);
check("no duplicate permission in a role",
  ROLES.filter((r) => new Set(ROLE_PERMISSIONS[r]).size !== ROLE_PERMISSIONS[r].length), []);

// a view permission is implied by its write counterpart: a role that may
// change something it cannot see is a role that will change the wrong thing
const pairs: [Permission, Permission][] = [
  ["orders.write", "orders.view"],
  ["requests.write", "requests.view"],
  ["promotions.write", "promotions.view"],
  ["finance.write", "finance.view"],
  ["pricing.publish", "pricing.view"],
  ["catalogue.import", "catalogue.view"],
  ["stock.adjust", "stock.view"],
  ["stock.sync", "stock.view"],
];
for (const [write, view] of pairs) {
  check(`${write} implies ${view}`,
    ROLES.filter((r) => can(r, write) && !can(r, view)), []);
}

// ---- the navigation -------------------------------------------------
const navPermissions = NAV.flatMap((g) => g.links.map(([, , p]) => p));
check("every menu entry names a real permission",
  navPermissions.filter((p) => !PERMISSIONS.includes(p)), []);
check("every menu entry is reachable by somebody",
  navPermissions.filter((p) => !ROLES.some((r) => can(r, p))), []);
check("no menu entry is duplicated",
  (() => {
    const hrefs = NAV.flatMap((g) => g.links.map(([href]) => href));
    return hrefs.filter((h, i) => hrefs.indexOf(h) !== i);
  })(), []);
// the panel must not be empty for any role, or signing in would look broken
for (const role of ROLES) {
  check(`${role} sees at least one module`,
    navPermissions.some((p) => can(role, p)), true);
}
check("the staff module is in the menu",
  navPermissions.includes("staff.manage"), true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
