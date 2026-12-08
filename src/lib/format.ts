/** Georgian lari formatting. The reference renders the decimals as a <sup>. */

export function formatPrice(value: number): { major: string; minor: string } {
  const fixed = Math.round(value * 100) / 100;
  const major = Math.floor(fixed);
  const minor = Math.round((fixed - major) * 100);
  // Grouped by hand rather than through toLocaleString: ICU data differs
  // between the Node build and the browser, which desynchronises hydration.
  return {
    major: String(major).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0"),
    minor: String(minor).padStart(2, "0"),
  };
}

export function formatPriceFlat(value: number): string {
  const { major, minor } = formatPrice(value);
  return `${major},${minor} ₾`;
}

/**
 * An integer, grouped the Georgian way, without asking the runtime.
 *
 * `toLocaleString("ka-GE")` cannot be used in anything that hydrates: Node
 * ships full ICU and returns "2000", while a browser without the ka-GE locale
 * falls back to its own and returns "2,000". The server HTML and the client
 * render then differ, React reports a text mismatch (#418) on every page that
 * does it, and the figure visibly changes after hydration. `formatPrice`
 * already grouped by hand for exactly this reason; this is the same rule for
 * plain numbers.
 */
export function formatNumber(value: number): string {
  const n = Math.round(value);
  const sign = n < 0 ? "-" : "";
  return sign + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

/** A money figure with its two decimals, deterministic for the same reason. */
export function formatMoney(value: number | string | null | undefined): string {
  return `${formatPriceFlat(Number(value ?? 0))}`;
}

/**
 * A date and time, written out rather than localised.
 *
 * Same hydration problem as the numbers, and worse: a browser without the
 * ka-GE locale reorders the parts. The fields are read in UTC+4 — the shop,
 * its customers and its sales team are all in Georgia, and a server rendering
 * in UTC would otherwise date an evening order to the next morning.
 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const tbilisi = new Date(d.getTime() + 4 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(tbilisi.getUTCDate())}.${p(tbilisi.getUTCMonth() + 1)}.${tbilisi.getUTCFullYear()}`
    + ` ${p(tbilisi.getUTCHours())}:${p(tbilisi.getUTCMinutes())}`;
}

export function discountPercent(price: number, oldPrice?: number | null): number | null {
  if (!oldPrice || oldPrice <= price) return null;
  return Math.round(((oldPrice - price) / oldPrice) * 100);
}

/**
 * A date in words.
 *
 * The month names are Georgian and go through the caller's dictionary, so an
 * English page reads „12 August, 2026" — `formatDate` stays pure and the
 * language stays with whoever is rendering.
 */
export function formatDate(iso: string, t: (s: string) => string = (x) => x): string {
  const months = [
    "იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი",
    "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი",
  ];
  const d = new Date(iso);
  return `${d.getDate()} ${t(months[d.getMonth()])}, ${d.getFullYear()}`;
}

/** 9-month instalment line used on the product page, as on the reference. */
export function instalment(price: number, months = 9): number {
  return price / months;
}
