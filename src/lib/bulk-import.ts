import type { Sheet } from "@/lib/import/parse";
import { isSampleIdentifier } from "@/lib/import/sample-row";
import { OVERRIDABLE_FIELDS, OVERRIDE_MAX, type OverridableField } from "@/lib/overrides";
import { normaliseName, normaliseSku, urlProblem } from "@/lib/photo-import";

/**
 * ONE FILE THAT UPDATES PRODUCTS, PRICES AND PHOTOGRAPHS (owner's request,
 * 2026-11-15).
 *
 * The panel already imports each of those separately — the product master,
 * the price list, the photo file. This is the same work from one sheet, with
 * one preview, so a seasonal update is one upload instead of three.
 *
 * 🔴 THE RULES, and each is here because of something in this catalogue or in
 * the way the three systems underneath actually behave.
 *
 * 1. AN EMPTY CELL CHANGES NOTHING. It is not „clear this field". A file
 *    exported from the panel and edited in two columns would otherwise wipe
 *    every other field of every row it touches.
 *
 * 2. A COLUMN THAT IS NOT IN THE FILE IS NOT TOUCHED. Same reason, one level
 *    up: a file with only SKU and ფასი changes prices and nothing else.
 *
 * 3. IDENTITY IS THE SKU WHEN THERE IS ONE. A name identifies a product only
 *    when the file carries no SKU column, and then it is NOT also treated as
 *    a rename — renaming by the only thing that finds the row would lose the
 *    row. With a SKU column present, დასახელება means „set this name".
 *
 * 4. A NAME MUST MATCH EXACTLY ONE PRODUCT. Measured 2026-11-14: 49 products
 *    are called „საშინაო ტექსტილი" and 29 share one subcategory name. A name
 *    that matches two is refused, never applied to both.
 *
 * 5. TEXT GOES IN AS AN OVERRIDE. `admin_overrides`, the same column the
 *    per-product screen writes, so the next catalogue import cannot undo it.
 *
 * 6. PRICES ARE PUBLISHED AS ONE VERSION, MERGED OVER THE ACTIVE ONE. This is
 *    the trap in the whole feature: `activate_price_version` flips which
 *    version the shop reads, it does not merge. Publishing only the file's 50
 *    rows would leave the other ~1,100 priced products with no price at all.
 *    So the apply step sends the active prices with the file's rows laid over
 *    them — exactly what the pricing screen's „partial" mode does.
 */

export const FIELD_LABEL: Record<string, string> = {
  name_ka: "დასახელება", subtitle_ka: "ქვესათაური", description_ka: "აღწერა",
  brand: "ბრენდი", material: "მასალა", colour_ka: "ფერი", size: "ზომა",
  badge_ka: "ბეჯი", seo_title: "SEO სათაური", seo_description: "SEO აღწერა",
  price: "ფასი", oldPrice: "ძველი ფასი", photo: "ფოტო",
};

export type BulkRow = {
  /** 1-based row in the sheet, so a problem can be pointed at */
  row: number;
  sku: string;
  /** the identifying name, when the file has no SKU column */
  name: string;
  fields: Partial<Record<OverridableField, string>>;
  price: number | null;
  oldPrice: number | null;
  photo: string;
};

/**
 * Which column is which.
 *
 * 🔴 THE ALIASES ARE CLAIMED, NOT MATCHED INDEPENDENTLY. „ფასი" is contained
 * in „ძველი ფასი", so a loose contains-match would find the old-price column
 * for both and publish last season's figure as the new price. Exact matches
 * are taken first, every column can be claimed once, and the longest alias
 * wins a contains-match.
 */
export const BULK_COLUMNS: { key: string; aliases: string[] }[] = [
  { key: "sku", aliases: ["sku", "არტიკული", "პროდუქტის კოდი", "კოდი", "item id", "code"] },
  { key: "oldPrice", aliases: ["ძველი ფასი", "საწყისი ფასი", "old price", "ძველი ღირებულება"] },
  { key: "price", aliases: ["ფასი", "price", "ღირებულება", "ახალი ფასი"] },
  { key: "photo", aliases: ["ფოტო", "photo", "image", "სურათი", "photo url", "ბმული"] },
  { key: "name_ka", aliases: ["დასახელება", "სახელი", "name", "პროდუქტი", "name_ka"] },
  { key: "subtitle_ka", aliases: ["ქვესათაური", "subtitle"] },
  { key: "description_ka", aliases: ["აღწერა", "description"] },
  { key: "brand", aliases: ["ბრენდი", "brand"] },
  { key: "material", aliases: ["მასალა", "material"] },
  { key: "colour_ka", aliases: ["ფერი", "colour", "color"] },
  { key: "size", aliases: ["ზომა", "size"] },
  { key: "badge_ka", aliases: ["ბეჯი", "badge", "ნიშანი"] },
  { key: "seo_title", aliases: ["seo სათაური", "seo title"] },
  { key: "seo_description", aliases: ["seo აღწერა", "seo description"] },
];

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** The header row's columns, each claimed by at most one meaning. */
export function resolveColumns(header: Sheet[number]): Record<string, number> {
  const cells = (header ?? []).map(norm);
  const taken = new Set<number>();
  const found: Record<string, number> = {};

  // exact first — a column headed exactly „ფასი" is the price, whatever else
  // the sheet contains
  for (const { key, aliases } of BULK_COLUMNS) {
    for (const alias of aliases) {
      const i = cells.indexOf(alias);
      if (i !== -1 && !taken.has(i)) { found[key] = i; taken.add(i); break; }
    }
  }
  // then contains, longest alias first, so „ძველი ფასი" is claimed before
  // „ფასი" can take it
  const rest = BULK_COLUMNS
    .filter((c) => found[c.key] === undefined)
    .map((c) => ({ ...c, aliases: [...c.aliases].sort((a, b) => b.length - a.length) }));
  for (const { key, aliases } of rest) {
    for (const alias of aliases) {
      const i = cells.findIndex((c, idx) => !taken.has(idx) && c.includes(alias));
      if (i !== -1) { found[key] = i; taken.add(i); break; }
    }
  }
  return found;
}

export type SheetProblem = { row: number; message: string };

export type ParsedBulkSheet = {
  rows: BulkRow[];
  problems: SheetProblem[];
  /** which meanings the file actually carries — the preview says so */
  columns: string[];
  /** true when a name identifies the row because there is no SKU column */
  byName: boolean;
};

export const BULK_ROW_LIMIT = 5000;

const money = (raw: unknown): number | null => {
  const text = String(raw ?? "").replace(/[\s₾]/g, "").replace(",", ".").trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : NaN;
};

export function parseBulkSheet(sheet: Sheet): ParsedBulkSheet {
  let headerAt = -1;
  let cols: Record<string, number> = {};
  for (let i = 0; i < Math.min(sheet.length, 8); i++) {
    const c = resolveColumns(sheet[i]);
    const identifies = c.sku !== undefined || c.name_ka !== undefined;
    const changes = Object.keys(c).some((k) => k !== "sku" && k !== "name_ka");
    if (identifies && changes) { headerAt = i; cols = c; break; }
  }
  if (headerAt === -1) {
    return {
      rows: [],
      problems: [{
        row: 1,
        message: "სათაურების სტრიქონი ვერ მოიძებნა — საჭიროა SKU (ან დასახელება) "
          + "და სულ მცირე ერთი შესაცვლელი სვეტი: ფასი, ფოტო, აღწერა…",
      }],
      columns: [],
      byName: false,
    };
  }

  const byName = cols.sku === undefined;
  const problems: SheetProblem[] = [];
  const rows: BulkRow[] = [];
  const seen = new Set<string>();

  for (let i = headerAt + 1; i < sheet.length; i++) {
    const line = sheet[i] ?? [];
    const at = i + 1;
    const cell = (key: string) =>
      cols[key] === undefined ? "" : String(line[cols[key]] ?? "").trim();

    const sku = cols.sku === undefined ? "" : normaliseSku(line[cols.sku]);
    const name = cell("name_ka");
    if (!sku && !name && line.every((v) => String(v ?? "").trim() === "")) continue;
    // the downloadable sample's own row — see `import/sample-row.ts`
    if (isSampleIdentifier(sku) || isSampleIdentifier(name)) continue;
    if (!sku && !name) { problems.push({ row: at, message: "არც SKU, არც დასახელება." }); continue; }

    const key = sku ? `sku:${sku}` : `name:${normaliseName(name)}`;
    if (seen.has(key)) {
      problems.push({ row: at, message: "ეს პროდუქტი ფაილში უკვე იყო." });
      continue;
    }
    seen.add(key);

    const fields: Partial<Record<OverridableField, string>> = {};
    let tooLong: string | null = null;
    for (const field of OVERRIDABLE_FIELDS) {
      // rule 3: with no SKU column the name is the identifier, not a rename
      if (field === "name_ka" && byName) continue;
      const value = cell(field);
      if (!value) continue;
      /**
       * 🔴 A CORRECTION LONGER THAN `OVERRIDE_MAX` IS SILENTLY DROPPED ON
       * READ. `cleanOverrideMap` refuses an over-long value, so the import
       * would store it, report „changed", and the site would go on showing
       * the old text — a success message for something that did not happen.
       * Found in the audit of 2026-11-18. It is refused here, with the row
       * number and the length, before anything is written.
       */
      if (value.length > OVERRIDE_MAX) {
        tooLong = `${FIELD_LABEL[field] ?? field}: ${value.length} სიმბოლო — `
          + `მაქსიმუმი ${OVERRIDE_MAX}.`;
        break;
      }
      fields[field] = value;
    }
    if (tooLong) { problems.push({ row: at, message: tooLong }); continue; }

    const price = money(cell("price"));
    const oldPrice = money(cell("oldPrice"));
    if (Number.isNaN(price)) {
      problems.push({ row: at, message: `ფასი რიცხვი არ არის: „${cell("price")}"` });
      continue;
    }
    if (Number.isNaN(oldPrice)) {
      problems.push({ row: at, message: `ძველი ფასი რიცხვი არ არის: „${cell("oldPrice")}"` });
      continue;
    }
    if (price !== null && price <= 0) {
      problems.push({ row: at, message: "ფასი ნულზე მეტი უნდა იყოს." });
      continue;
    }

    const photo = cell("photo");
    if (photo) {
      const bad = urlProblem(photo);
      if (bad) { problems.push({ row: at, message: bad }); continue; }
    }

    rows.push({ row: at, sku, name, fields, price, oldPrice, photo });
    if (rows.length >= BULK_ROW_LIMIT) {
      problems.push({
        row: at,
        message: `ფაილში ${BULK_ROW_LIMIT}-ზე მეტი სტრიქონია — დანარჩენი არ წაკითხულა.`,
      });
      break;
    }
  }

  return { rows, problems, columns: Object.keys(cols), byName };
}

// ---------------------------------------------------------------------
// what each row would change
// ---------------------------------------------------------------------

export type Change = { field: string; from: string; to: string };

export type Current = {
  sku: string;
  name: string;
  /** the value each overridable field has now, merged as the site shows it */
  fields: Partial<Record<OverridableField, string>>;
  price: number | null;
  oldPrice: number | null;
  photo: string;
};


const short = (v: string, n = 40) => (v.length > n ? `${v.slice(0, n)}…` : v);

/**
 * The difference between the row and the product as it is today.
 *
 * Only real differences are listed: a file re-uploaded unchanged produces an
 * empty list and the preview says „უცვლელი", which is what makes it safe to
 * run the same file twice.
 */
export function changesFor(row: BulkRow, now: Current): Change[] {
  const out: Change[] = [];
  for (const [field, value] of Object.entries(row.fields)) {
    const current = (now.fields[field as OverridableField] ?? "").trim();
    if (current === value.trim()) continue;
    out.push({ field, from: short(current), to: short(value) });
  }
  if (row.price !== null && row.price !== now.price) {
    out.push({ field: "price", from: now.price === null ? "" : String(now.price), to: String(row.price) });
  }
  if (row.oldPrice !== null && row.oldPrice !== now.oldPrice) {
    out.push({
      field: "oldPrice",
      from: now.oldPrice === null ? "" : String(now.oldPrice),
      to: String(row.oldPrice),
    });
  }
  if (row.photo && row.photo !== now.photo) {
    out.push({ field: "photo", from: short(now.photo, 28), to: short(row.photo, 28) });
  }
  return out;
}

export type BulkSummary = {
  ready: number;
  unchanged: number;
  missing: number;
  ambiguous: number;
  unreachable: number;
  prices: number;
  photos: number;
  texts: number;
};

/**
 * 🔴 THE PRICE LIST THE IMPORT PUBLISHES.
 *
 * `activate_price_version` flips which version the storefront reads; it does
 * NOT merge. So a version built from the file's rows alone would leave every
 * product the file does not mention with no price at all — on 2026-11-15 that
 * is about 1,100 of the 1,159 priced products, and the shop would look as if
 * its prices had been deleted.
 *
 * The published list is therefore the ACTIVE one with the file laid over it,
 * which is exactly what the pricing screen's „partial" mode does. Pure, and
 * tested, because it cannot be tried out safely anywhere else: the only way
 * to find out it was wrong would be to publish it.
 */
export type PriceIn = { sku: string; price: number; oldPrice?: number | null };

export function mergePrices(
  active: PriceIn[],
  wanted: { sku: string; price: number | null; oldPrice: number | null }[],
): PriceIn[] {
  const merged = new Map<string, PriceIn>();
  for (const r of active) merged.set(r.sku, r);
  for (const r of wanted) {
    if (!r.sku || r.price === null || !Number.isFinite(r.price) || r.price <= 0) continue;
    const before = merged.get(r.sku);
    merged.set(r.sku, {
      sku: r.sku,
      price: r.price,
      // an old price the file does not mention keeps whatever it had, so a
      // price-only row cannot silently drop a product's „was" figure
      oldPrice: r.oldPrice ?? before?.oldPrice ?? null,
    });
  }
  return [...merged.values()];
}
