/**
 * The price list on „ფასების მართვა", and correcting one row of it by hand
 * (owner's request, 2026-11-21).
 *
 * 🔴 A MANUAL CORRECTION IS A PUBLISHED VERSION, NOT AN UPDATE. The storefront
 * reads exactly one ACTIVE price version and nothing else, so there is no row
 * to edit in place that the shop would see — and `activate_price_version`
 * flips the whole list at once. Publishing one row alone would therefore
 * UNPRICE the other 1,158 priced products. So a correction does what the bulk
 * import already does: takes the active list, lays the one changed row over
 * it, and publishes that as the new version. `mergePrices` is the same
 * function, used the same way.
 *
 * What lives here is only the arithmetic and the refusals — no database, no
 * React — so both the form and the route can ask the same module what a valid
 * price is, and a test can ask without either.
 */

export type PriceRow = {
  sku: string;
  name: string;
  barcode: string | null;
  isVisible: boolean;
  isActive: boolean;
  /** null when this product has no published price at all */
  price: number | null;
  /** the struck-through figure; null when there is no promotion */
  oldPrice: number | null;
};

/**
 * The discount, as a whole percent.
 *
 * 🔴 THE SAME ROUNDING AS THE DATABASE, deliberately. `v_active_prices`
 * computes `round((old_price - price) / old_price * 100)::integer`, and this
 * screen shows a figure the customer will also see on the product card. Two
 * roundings of the same fraction is how a panel comes to say 21% where the
 * shop says 20%.
 *
 * Returns null when there is no promotion — an `old_price` at or below the
 * price is not a discount, which is also why the column itself refuses one
 * (`product_prices_old_price_above_price`). A „0%" badge on a product that is
 * not discounted is worse than no badge.
 */
export function discountPercent(
  price: number | null, oldPrice: number | null,
): number | null {
  if (price === null || oldPrice === null) return null;
  if (!Number.isFinite(price) || !Number.isFinite(oldPrice)) return null;
  if (oldPrice <= price || oldPrice <= 0) return null;
  return Math.round((oldPrice - price) / oldPrice * 100);
}

// ------------------------------------------------------------ what is a price
/** `numeric(12,2)` — beyond this the database refuses the row anyway. */
export const PRICE_MAX = 9_999_999_999.99;

const money = (n: number) => Math.round(n * 100) / 100;

/**
 * A typed price, or null when it is not one.
 *
 * Accepts what a person types — a comma for the decimal point, spaces, a
 * pasted ₾ — and refuses the empty field, text, 0 and anything negative.
 * `Number("")` is 0 and `Number("1e999")` is Infinity, so neither an empty
 * cell nor a pasted exponent can slip through as „a price".
 */
export function parsePrice(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 && raw <= PRICE_MAX ? money(raw) : null;
  }
  const text = String(raw ?? "").trim().replace(/\s/g, "").replace(/₾/g, "").replace(",", ".");
  if (text === "" || !/^\d*\.?\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0 || value > PRICE_MAX) return null;
  return money(value);
}

export type PriceEdit = {
  /** the figure the customer pays */
  price: number;
  /** the struck-through figure, or null for „no promotion" */
  oldPrice: number | null;
};

export type PriceEditResult =
  | { ok: true; value: PriceEdit; note: string | null }
  | { ok: false; error: string };

/**
 * Checks a correction before anything is published.
 *
 * 🔴 „OLD PRICE EQUALS PRICE" IS NOT AN ERROR AND IS NOT A DISCOUNT. The
 * column stores NULL for it, so typing the same figure twice would otherwise
 * be accepted and then silently disappear. It is accepted, stored as „no
 * promotion", and the screen is told so in `note` — a value that vanishes
 * without a word is how somebody comes to believe they set something they did
 * not.
 *
 * 🔴 „OLD PRICE BELOW PRICE" IS REFUSED rather than quietly dropped. The
 * database's own constraint would store NULL and the row would publish looking
 * successful, with the „was" figure gone. Almost always it means the two
 * fields were filled in the wrong order.
 */
export function validatePriceEdit(rawPrice: unknown, rawOld: unknown): PriceEditResult {
  const price = parsePrice(rawPrice);
  if (price === null) {
    return { ok: false, error: "ფასი უნდა იყოს 0-ზე მეტი რიცხვი." };
  }

  const oldText = String(rawOld ?? "").trim();
  if (oldText === "") return { ok: true, value: { price, oldPrice: null }, note: null };

  const oldPrice = parsePrice(rawOld);
  if (oldPrice === null) {
    return {
      ok: false,
      error: "საწყისი ფასი უნდა იყოს 0-ზე მეტი რიცხვი, ან დატოვეთ ცარიელი.",
    };
  }
  if (oldPrice < price) {
    return {
      ok: false,
      error: "საწყისი ფასი ფასდაკლებულზე ნაკლები ვერ იქნება — შეამოწმეთ, ველები ხომ არ აირია.",
    };
  }
  if (oldPrice === price) {
    return {
      ok: true,
      value: { price, oldPrice: null },
      note: "საწყისი და ფასდაკლებული ერთი და იგივეა — ფასდაკლება არ დაფიქსირდება.",
    };
  }
  return { ok: true, value: { price, oldPrice }, note: null };
}

// ------------------------------------------------------------- finding a row
export const PRICE_PAGE_SIZE = 25;

export type PriceFilter = {
  /** SKU, name or barcode */
  query: string;
  group: "all" | "discounted" | "priced" | "unpriced";
  page: number;
};

export const EMPTY_PRICE_FILTER: PriceFilter = { query: "", group: "all", page: 1 };

export const GROUP_LABEL: Record<PriceFilter["group"], string> = {
  all: "ყველა",
  discounted: "ფასდაკლებით",
  priced: "ფასიანი",
  unpriced: "ფასის გარეშე",
};

export function parsePriceFilter(params: URLSearchParams): PriceFilter {
  const group = params.get("pgroup") ?? "all";
  const page = Number(params.get("ppage") ?? "1");
  return {
    query: (params.get("pq") ?? "").trim().slice(0, 80),
    group: group === "discounted" || group === "priced" || group === "unpriced" ? group : "all",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** The filter as a query string, so a filtered list can be linked and reloaded. */
export function priceFilterParams(filter: PriceFilter, override: Partial<PriceFilter> = {}): string {
  const f = { ...filter, ...override };
  const params = new URLSearchParams();
  if (f.query) params.set("pq", f.query);
  if (f.group !== "all") params.set("pgroup", f.group);
  if (f.page > 1) params.set("ppage", String(f.page));
  const text = params.toString();
  return text ? `?${text}` : "";
}

const fold = (v: string) => v.trim().toLowerCase();

/**
 * 🔴 AN EXACT SKU WINS, WHATEVER ELSE MATCHES. The owner's first use of this
 * screen is „I have the article number in front of me" — and a catalogue where
 * `1504023` is also a substring of `11504023` would otherwise bury the row
 * they asked for under rows they did not. Exact SKU first, then SKU contains,
 * then barcode, then the name.
 */
export function matchesPriceQuery(row: PriceRow, query: string): boolean {
  const q = fold(query);
  if (!q) return true;
  return (
    fold(row.sku) === q ||
    fold(row.sku).includes(q) ||
    fold(row.barcode ?? "").includes(q) ||
    fold(row.name).includes(q)
  );
}

function rank(row: PriceRow, query: string): number {
  const q = fold(query);
  if (!q) return 0;
  if (fold(row.sku) === q) return 0;
  if (fold(row.sku).startsWith(q)) return 1;
  if (fold(row.sku).includes(q)) return 2;
  if (fold(row.barcode ?? "") === q) return 3;
  return 4;
}

export function filterPriceRows(rows: PriceRow[], filter: PriceFilter): PriceRow[] {
  const out = rows.filter((r) => {
    if (!matchesPriceQuery(r, filter.query)) return false;
    if (filter.group === "discounted") return discountPercent(r.price, r.oldPrice) !== null;
    if (filter.group === "priced") return r.price !== null;
    if (filter.group === "unpriced") return r.price === null;
    return true;
  });
  if (!filter.query) return out;
  // a stable sort: same rank keeps the catalogue's own order
  return out
    .map((row, i) => ({ row, i, r: rank(row, filter.query) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.row);
}

export function pricePageOf(rows: PriceRow[], filter: PriceFilter): PriceRow[] {
  const from = (filter.page - 1) * PRICE_PAGE_SIZE;
  return rows.slice(from, from + PRICE_PAGE_SIZE);
}

export function pricePages(total: number): number {
  return Math.max(1, Math.ceil(total / PRICE_PAGE_SIZE));
}
