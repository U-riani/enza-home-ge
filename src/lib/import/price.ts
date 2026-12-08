import { CURRENCY, type PriceRecord } from "@/lib/pricing-types";
import { EMPTY_COUNTS, type VersionCounts } from "@/lib/datasets";
import type { Sheet } from "./parse";
import { isSampleIdentifier } from "./sample-row";

/**
 * Price sheet parsing.
 *
 * The owner's price file does not have a fixed name or a fixed layout, so the
 * columns are found by alias and the header row is located rather than
 * assumed. What is NOT flexible is the meaning: an identifier and a current
 * price are required, and if either cannot be identified with confidence the
 * whole file is refused rather than half-read.
 */

/**
 * Column aliases.
 *
 * The owner's file heads the customer-facing figure `ფასდაკლებული ფასი` and the
 * struck-through one `საწყისი ღირებულება`, with the identifier under
 * `არტიკული`. The `%` column in that file is derived from the other two and is
 * deliberately NOT imported: the site recomputes it, which lands on the same
 * number and cannot drift from the prices it describes.
 *
 * More specific aliases come first, so `ფასდაკლებული ფასი` is matched as the
 * current price before the looser `ფასი` prefix rule can claim it.
 */
export const PRICE_COLUMNS = {
  sku: ["არტიკული", "შტრიხკოდი", "sku", "item id", "itemid", "barcode", "კოდი", "პროდუქტის კოდი", "stok kodu"],
  price: ["ფასდაკლებული ფასი", "ახალის ფასდაკლებული ფასი", "ფასი", "ახალი ფასი", "საცალო ფასი", "price", "new price", "retail price", "fiyat"],
  oldPrice: ["საწყისი ღირებულება", "ახალი საწყისი ფასი", "ძველი ფასი", "old price", "was", "list price", "eski fiyat"],
  discountPercent: ["ფასდაკლება %", "ფასდაკლება", "discount %", "discount", "indirim"],
} as const;

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function findColumn(
  header: Sheet[number],
  aliases: readonly string[],
  taken: ReadonlySet<number> = new Set(),
): number {
  const cells = (header ?? []).map(norm);
  for (const a of aliases) {
    const i = cells.indexOf(a);
    if (i !== -1 && !taken.has(i)) return i;
  }
  for (const a of aliases) {
    const i = cells.findIndex((c, n) => !taken.has(n) && c.startsWith(a));
    if (i !== -1) return i;
  }
  return -1;
}

function findHeaderRow(sheet: Sheet): number {
  let best = 0, bestScore = -1;
  for (let i = 0; i < Math.min(sheet.length, 8); i++) {
    let score = 0;
    if (findColumn(sheet[i], PRICE_COLUMNS.sku) !== -1) score++;
    if (findColumn(sheet[i], PRICE_COLUMNS.price) !== -1) score++;
    if (score > bestScore) { bestScore = score; best = i; }
    if (score === 2) break;
  }
  return best;
}

/** Identifiers are compared with leading zeros stripped, as elsewhere. */
export function normaliseSku(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s;
}

function toMoney(raw: unknown): number | null {
  const s = String(raw ?? "").trim().replace(/\s/g, "").replace(/[₾]/g, "").replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

export type PriceRowIssue = {
  row: number;
  sku: string | null;
  status: "invalid" | "unmatched" | "duplicate";
  message: string;
};

/** A row that parsed cleanly but looks wrong enough to check by hand. */
export type PriceSuspect = {
  row: number;
  sku: string;
  price: number;
  oldPrice: number;
  reason: string;
  /** false when the article is not in our catalogue, so nothing imports either way */
  inCatalogue: boolean;
};

export type PriceParse = {
  fileName: string;
  rejected: boolean;
  errors: string[];
  records: PriceRecord[];
  issues: PriceRowIssue[];
  counts: VersionCounts;
  /** true when the sheet carried an explicit old-price column */
  hasOldPrice: boolean;
  hasDiscountPercent: boolean;
  /** rows worth a human look before publishing */
  suspects: PriceSuspect[];
  /** the sheet that was read, and anything skipped */
  sheetName?: string;
  skippedSheets?: string[];
};

export function parsePriceSheet(
  sheet: Sheet,
  fileName: string,
  knownSkus: Set<string>,
): PriceParse {
  const out: PriceParse = {
    fileName, rejected: false, errors: [], records: [], issues: [],
    counts: { ...EMPTY_COUNTS }, hasOldPrice: false, hasDiscountPercent: false,
    suspects: [],
  };

  if (!sheet || sheet.length < 2) {
    out.rejected = true;
    out.errors.push("ფაილი ცარიელია ან სათაურის მწკრივი აკლია.");
    return out;
  }

  const hr = findHeaderRow(sheet);
  const header = sheet[hr];
  // resolved most-specific first, each claiming its column so a looser alias
  // cannot later match the same one
  const taken = new Set<number>();
  const claim = (i: number) => { if (i !== -1) taken.add(i); return i; };
  const cOld = claim(findColumn(header, PRICE_COLUMNS.oldPrice, taken));
  const cPrice = claim(findColumn(header, PRICE_COLUMNS.price, taken));
  const cSku = claim(findColumn(header, PRICE_COLUMNS.sku, taken));
  const cPct = claim(findColumn(header, PRICE_COLUMNS.discountPercent, taken));
  out.hasOldPrice = cOld !== -1;
  out.hasDiscountPercent = cPct !== -1;

  if (cSku === -1) out.errors.push("სავალდებულო სვეტი ვერ მოიძებნა: შტრიხკოდი / SKU.");
  if (cPrice === -1) out.errors.push("სავალდებულო სვეტი ვერ მოიძებნა: ფასი.");
  if (out.errors.length) {
    out.rejected = true;
    out.errors.push("სვეტების ამოცნობა ვერ მოხერხდა — ფაილი არ გამოყენებულა.");
    return out;
  }

  const seen = new Map<string, number>();
  const headerAliases = new Set<string>([...PRICE_COLUMNS.sku, ...PRICE_COLUMNS.price]);

  for (let i = hr + 1; i < sheet.length; i++) {
    const raw = sheet[i];
    if (!raw || raw.every((c) => String(c ?? "").trim() === "")) continue;
    if (headerAliases.has(norm(raw[cSku]))) continue;
    const row = i + 1;
    const sku = normaliseSku(raw[cSku]);
    // the downloadable sample's own row: skipped before it is counted, so a
    // template uploaded as-is reports „0 rows" rather than „1 unmatched"
    if (isSampleIdentifier(sku)) continue;
    out.counts.rows += 1;
    const fail = (status: PriceRowIssue["status"], message: string) => {
      out.issues.push({ row, sku: sku || null, status, message });
      out.counts[status === "invalid" ? "invalid" : status === "duplicate" ? "duplicate" : "unmatched"] += 1;
    };

    if (!sku) { fail("invalid", "იდენტიფიკატორი ცარიელია"); continue; }
    if (seen.has(sku)) { fail("duplicate", `დუბლიკატი — იხ. მწკრივი ${seen.get(sku)}`); continue; }
    seen.set(sku, row);

    const price = toMoney(raw[cPrice]);
    if (price === null) { fail("invalid", `ფასი არ იკითხება: „${raw[cPrice] ?? ""}“`); continue; }
    if (price < 0) { fail("invalid", `ფასი უარყოფითია: ${price}`); continue; }
    if (price === 0) { fail("invalid", "ფასი 0-ია — დაზუსტება საჭიროა"); continue; }

    let oldPrice: number | null = null;
    if (cOld !== -1) {
      const o = toMoney(raw[cOld]);
      if (o !== null) {
        if (o < 0) { fail("invalid", `ძველი ფასი უარყოფითია: ${o}`); continue; }
        // an old price at or below the current one is not a promotion
        oldPrice = o > price ? o : null;
        if (o < price) {
          // the "discounted" figure is above the original: almost certainly a
          // typo. The row is kept without a promotion, and flagged for review.
          out.suspects.push({
            row, sku, price, oldPrice: o,
            reason: `ფასდაკლებული ფასი (${price}) საწყისზე (${o}) მაღალია — შესამოწმებელია`,
            inCatalogue: knownSkus.has(sku),
          });
        }
      }
    } else if (cPct !== -1) {
      // a percentage alone cannot be turned into a promotion without the
      // owner's confirmed rule, so it is read but never used to invent prices
      const pct = toMoney(raw[cPct]);
      if (pct !== null && (pct < 0 || pct >= 100)) {
        fail("invalid", `ფასდაკლების არასწორი მნიშვნელობა: ${pct}`);
        continue;
      }
    }

    if (!knownSkus.has(sku)) { fail("unmatched", "ასეთი პროდუქტი კატალოგში არ არის"); continue; }

    out.records.push({ sku, price, oldPrice, currency: CURRENCY, sourceRow: row });
    out.counts.matched += 1;
  }

  if (out.records.length === 0) {
    out.rejected = true;
    out.errors.push("ვერცერთი მწკრივი ვერ დაემთხვა კატალოგს — ფაილი არ გამოყენებულა.");
  }
  return out;
}
