/**
 * Who may do what in the admin panel (§31.17).
 *
 * The specification defers the permission matrix to §60, so this is a first
 * cut written from what the modules actually do — not an invented hierarchy.
 * It lives in code rather than in rows because a matrix in the database is a
 * matrix nobody reviews: this one is diffable, and the tests below it fail
 * when a role quietly gains the ability to publish prices.
 *
 * Data-free and client-safe: the layout filters navigation with it, the pages
 * guard themselves with it, and every write route checks it again on the
 * server. The filtered navigation is a convenience, never the control — a
 * hidden link that still works is not a permission.
 */

export const ROLES = ["OWNER", "MANAGER", "SALES", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "მფლობელი",
  MANAGER: "მენეჯერი",
  SALES: "გაყიდვები",
  VIEWER: "დამკვირვებელი",
};

export const ROLE_NOTE: Record<Role, string> = {
  OWNER: "ყველაფერი, თანამშრომლების მართვის ჩათვლით.",
  MANAGER: "ყველაფერი, თანამშრომლების მართვის გარდა.",
  SALES:
    "მხოლოდ შეკვეთები და ფინანსები — შეკვეთები, პოზიციები, მოთხოვნები, " +
    "გადახდები, დაბრუნებები, თანხის დაბრუნება. კატალოგს, ფასებს, მარაგს " +
    "და პარამეტრებს ვერც ხედავს, ვერც ცვლის.",
  VIEWER:
    "იგივე ექვსი გვერდი, მხოლოდ კითხვით — ვერაფერს ცვლის. " +
    "შეკვეთის კლიენტის ნომერს ხედავს, რადგან ის შეკვეთის ნაწილია.",
};

export const PERMISSIONS = [
  "orders.view", "orders.write",
  "requests.view", "requests.write",
  "customers.view",
  "stock.view", "stock.adjust", "stock.sync",
  "catalogue.view", "catalogue.import", "catalogue.edit",
  "pricing.view", "pricing.publish",
  "promotions.view", "promotions.write",
  "finance.view", "finance.write",
  "integrations.view",
  "history.view",
  "settings.write",
  "staff.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABEL: Record<Permission, string> = {
  "orders.view": "შეკვეთების ნახვა",
  "orders.write": "შეკვეთის სტატუსი, რედაქტირება, APEX-ის ნომერი",
  "requests.view": "მოთხოვნების ნახვა",
  "requests.write": "მოთხოვნაზე მუშაობა",
  "customers.view": "კლიენტების ნახვა (პერსონალური მონაცემები)",
  "stock.view": "მარაგის ნახვა",
  "stock.adjust": "მარაგის ხელით კორექტირება (§33)",
  "stock.sync": "APEX-ის მარაგის სინქრონიზაცია (§17)",
  "catalogue.view": "პროდუქტების ნახვა",
  "catalogue.import": "პროდუქტების იმპორტი და ხილვადობა",
  "catalogue.edit": "პროდუქტის ხელით შესწორება (ზომა, ფერი, კატეგორიები)",
  "pricing.view": "ფასების ნახვა",
  "pricing.publish": "ფასების გამოქვეყნება",
  "promotions.view": "კამპანიების ნახვა",
  "promotions.write": "კამპანიების შეცვლა",
  "finance.view": "გადახდების, დაბრუნებების, refund-ების ნახვა",
  "finance.write": "გადახდის/დაბრუნების/refund-ის დაფიქსირება",
  "integrations.view": "ინტეგრაციის ჟურნალი",
  "history.view": "ცვლილებების ისტორია",
  "settings.write": "საიტის პარამეტრები",
  "staff.manage": "თანამშრომლები და უფლებები",
};

/**
 * 🔴 NARROWED ON THE OWNER'S INSTRUCTION, 2026-11-13.
 *
 * SALES and VIEWER used to carry `catalogue.view`, `pricing.view`,
 * `stock.view`, `customers.view`, `history.view` and (for VIEWER)
 * `promotions.view` and `integrations.view` — read-only, but enough to open
 * the catalogue, the price list, the warehouse and the integration log. The
 * owner asked for the opposite: these two roles work in TWO groups and
 * nowhere else — orders and money.
 *
 * That is six screens, and they are the six the owner named:
 *
 *   /admin/orders · /admin/order-items · /admin/requests
 *   /admin/payments · /admin/returns · /admin/refunds
 *
 * plus `/admin` itself, which is only a landing page and filters its own
 * cards by permission — a role that cannot read the catalogue does not see
 * the catalogue figure on it.
 *
 * `customers.view` is deliberately NOT here any more, so `/admin/customers`
 * — the whole customer list, with telephone numbers — is closed to both. The
 * contact details of the order being worked are still visible on the order,
 * because they are part of it; what is gone is the directory.
 *
 * `history.view` is gone too: the global journal spans prices, stock and
 * settings. Each order still carries its own trail on its own card, which is
 * where a consultant needs it.
 *
 * `tests/admin-roles.test.ts` states this as the rule and fails if either
 * role gains anything outside the two groups.
 */
const SALES: Permission[] = [
  "orders.view", "orders.write",
  "requests.view", "requests.write",
  "finance.view", "finance.write",
];

const VIEWER: Permission[] = [
  "orders.view", "requests.view", "finance.view",
];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  OWNER: PERMISSIONS,
  // everything the owner has except the one that lets a person grant
  // themselves the rest
  MANAGER: PERMISSIONS.filter((p) => p !== "staff.manage"),
  SALES,
  VIEWER,
};

export function can(role: Role | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * The navigation, with the permission each entry needs.
 *
 * One list for the whole panel: a module added here without a permission
 * would be a module with no owner, and the layout refuses to render an entry
 * whose permission the signed-in person does not hold.
 */
export type NavGroupId = "orders" | "finance" | "catalogue" | "stock" | "other";

/**
 * The two groups the restricted roles may work in, and the one page outside
 * them they are still allowed — the landing page, which shows each role only
 * the figures it has the permission to read.
 *
 * Named here rather than matched on the Georgian label, so renaming a heading
 * cannot quietly widen anybody's access.
 */
export const RESTRICTED_ROLES: readonly Role[] = ["SALES", "VIEWER"];
export const RESTRICTED_GROUPS: readonly NavGroupId[] = ["orders", "finance"];
export const RESTRICTED_EXTRA_PATHS: readonly string[] = ["/admin"];

export const NAV: {
  id: NavGroupId;
  label: string;
  links: [string, string, Permission][];
}[] = [
  {
    id: "orders",
    label: "შეკვეთები",
    links: [
      ["/admin/orders", "შეკვეთები", "orders.view"],
      ["/admin/order-items", "პოზიციები", "orders.view"],
      ["/admin/requests", "მოთხოვნები", "requests.view"],
    ],
  },
  {
    id: "finance",
    label: "ფინანსები",
    links: [
      ["/admin/payments", "გადახდები", "finance.view"],
      ["/admin/returns", "დაბრუნებები", "finance.view"],
      ["/admin/refunds", "თანხის დაბრუნება", "finance.view"],
    ],
  },
  {
    id: "catalogue",
    label: "კატალოგი",
    links: [
      ["/admin/product-master", "პროდუქტები", "catalogue.view"],
      ["/admin/bulk", "სრული იმპორტი", "catalogue.edit"],
      ["/admin/products", "პროდუქტის შესწორება", "catalogue.edit"],
      ["/admin/categories", "კატეგორიები", "catalogue.edit"],
      ["/admin/products/variants", "ზომების ჯგუფები", "catalogue.edit"],
      ["/admin/pricing", "ფასები", "pricing.view"],
      ["/admin/coverage", "ERP-ის დაფარვა", "catalogue.view"],
      ["/admin/promotions", "კამპანიები", "promotions.view"],
      ["/admin/media", "საიტის ფოტოები", "settings.write"],
    ],
  },
  {
    id: "stock",
    label: "მარაგი",
    links: [
      ["/admin/stock", "მარაგი", "stock.view"],
      ["/admin/integrations", "ინტეგრაციები", "integrations.view"],
      ["/admin/launch", "გაშვებისთვის მზადყოფნა", "integrations.view"],
    ],
  },
  {
    id: "other",
    label: "სხვა",
    links: [
      ["/admin", "მიმოხილვა", "orders.view"],
      ["/admin/customers", "მომხმარებლები", "customers.view"],
      ["/admin/history", "ისტორია", "history.view"],
      ["/admin/staff", "თანამშრომლები", "staff.manage"],
    ],
  },
];
