/**
 * Site navigation — mirrors the reference's information architecture.
 *
 * The reference's category row carries all of its top-level categories, each
 * opening its own multi-column mega menu. That structure is reproduced here
 * rather than simplified; only the labels are Georgian.
 *
 * `პროდუქცია` is the one addition the Georgian brief asked for: a master
 * catalogue entry that opens an all-categories panel.
 */

export const ANNOUNCEMENTS = [
  { text: "2000 ₾-ზე მეტ შენაძენზე მიწოდება და აწყობა უფასოა", href: "/delivery-policy" },
  { text: "ავეჯის დიდი ნაწილი შეკვეთით — ჩამოსვლის ვადა 1–2 თვე", href: "/products" },
];

/** Small links beside the logo, matching `.header__coorp` on the reference. */
export const UTILITY_LINKS = [
  { label: "დაგეგმე ენზას არქიტექტორებთან", href: "/interior-design" },
  { label: "მაღაზიები", href: "/stores" },
  { label: "ბლოგი", href: "/blog" },
  { label: "კამპანიები", href: "/campaigns", highlight: true },
];

export type NavItem = {
  label: string;
  /** compact label for the category row — the reference uses one or two words */
  short?: string;
  href: string;
  /** category slug whose mega menu this item opens */
  category?: string;
  /** opens the all-categories panel instead of a single category */
  master?: boolean;
  tone?: "outlet" | "brand";
};

/**
 * The compact labels the category row uses when the full one is too long.
 *
 * Keyed by slug and not by position, so it survives the owner reordering or
 * renaming a category; a slug with no entry here simply uses its full label.
 */
export const NAV_SHORT: Record<string, string> = {
  extra: "დამატებითი",
  accessories: "აქსესუარი",
};

/** The master entry, which opens the all-categories panel. */
const NAV_HEAD: NavItem = { label: "პროდუქცია", href: "/products", master: true };

/** Not categories: they are their own pages and are never in the tree. */
const NAV_TAIL: NavItem[] = [
  { label: "აუთლეტი", href: "/outlet", tone: "outlet" },
  { label: "FIT & FLEX", href: "/fit-and-flex", tone: "brand" },
];

/**
 * The category row, built from whatever tree is in force (0031).
 *
 * This used to be a literal list of eleven categories. It is generated now
 * because the owner can create a category in the panel, and a menu that did
 * not include it would make the new category unreachable from every page of
 * the site — findable only by typing its address.
 */
export function categoryNav(
  tree: { slug: string; label: string }[],
): NavItem[] {
  return [
    NAV_HEAD,
    ...tree.map((c) => ({
      label: c.label,
      short: NAV_SHORT[c.slug],
      href: `/products/${c.slug}`,
      category: c.slug,
    })),
    ...NAV_TAIL,
  ];
}

/** The two non-category entries on their own, for the mobile drawer. */
export const SPECIAL_NAV = NAV_TAIL;

/** Static pages, shown in the footer and the mobile drawer. */
export const INFO_NAV = [
  { label: "ჩვენს შესახებ", href: "/about" },
  { label: "მიწოდების პოლიტიკა", href: "/delivery-policy" },
  { label: "დაბრუნების პოლიტიკა", href: "/return-policy" },
  { label: "კონტაქტი", href: "/contact" },
];
