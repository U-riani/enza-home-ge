import "server-only";
import { selectAllAdmin } from "@/lib/admin-db";
import { coverage } from "@/lib/coverage-admin";
import { finderCatalogue } from "@/lib/products-admin";
import { GROUP_LABEL, groupOf } from "@/lib/coverage";
import type { XlsxSheet } from "@/lib/xlsx";
import { EXPORTS, type ExportId } from "@/lib/export-tables";
export { EXPORTS, type ExportId } from "@/lib/export-tables";

/**
 * Every table in the admin, as an Excel file (owner's rule, 2026-11-14:
 * anything exported is exported as Excel and nothing else).
 *
 * One declarative list rather than an export button written per screen, for
 * two reasons that have both bitten this project before:
 *
 *   · a read that is capped silently. The screens read a WINDOW — 100
 *     customers, 200 journal entries — and an export built on the same call
 *     would hand the owner 100 rows of 3,000 and call it the customer list.
 *     Everything here goes through `selectAllAdmin`, which pages and refuses
 *     to stop early;
 *   · columns that quietly disappear. The rows are taken as they come
 *     (`select=*` where the screen reads a view) and the headers are
 *     translated by the map below, so a column added to a view appears in the
 *     next export under its own name instead of being dropped because nobody
 *     listed it.
 */

/**
 * The two tables that are ASSEMBLED rather than read.
 *
 * The product NAME and SIZE a person sees are the corrected ones, merged over
 * the import in `finderCatalogue`. Exporting the raw column would hand back
 * the spreadsheet's name for every product somebody has fixed by hand.
 */
EXPORTS.products.load = async () => {
  const data = await finderCatalogue();
  return data.rows.map((p) => ({
    sku: p.sku,
    name_ka: p.name,
    size: p.size,
    colour_ka: p.colours.join(", "),
    category: p.category,
    subcategories: p.subs.join(", "),
    is_visible: p.visible,
    corrected: p.corrected,
  }));
};

EXPORTS.coverage.load = async () => {
  const { unlinked } = await coverage();
  return unlinked.map((p) => ({
    sku: p.sku,
    name_ka: p.name_ka,
    brand: p.brand,
    group: GROUP_LABEL[groupOf(p)],
    priced: p.priced,
    is_visible: p.is_visible,
    is_active: p.is_active,
  }));
};

/**
 * Georgian headers for the columns these tables actually carry.
 *
 * A column with no entry keeps its own name rather than being dropped — an
 * export that silently omits a field is worse than one with an English
 * header, and this map is the only thing that would ever go out of date.
 */
const HEADERS: Record<string, string> = {
  sku: "SKU", sku_at_purchase: "SKU", order_number: "შეკვეთის ნომერი",
  name_ka: "დასახელება", product_name_at_purchase: "დასახელება",
  apex_product_code: "APEX კოდი", apex_order_number: "APEX შეკვეთა",
  brand: "ბრენდი", size: "ზომა", colour: "ფერი", colour_ka: "ფერი",
  size_at_purchase: "ზომა",
  category: "კატეგორია", subcategories: "ქვეკატეგორიები", group: "ჯგუფი",
  quantity: "რაოდენობა", unit_price_at_purchase: "ერთეულის ფასი",
  // the agreed-price columns (0037). `order_status` is the order's, not the
  // line's — the view carries both and a sheet with two „სტატუსი" columns
  // tells nobody which is which
  original_unit_price: "საწყისი ფასი", agreed_unit_price: "შეთანხმებული ფასი",
  effective_unit_price: "ფაქტობრივი ფასი", discount_amount: "სხვაობა ₾",
  discount_percent: "სხვაობა %", agreed_price_at: "ფასი შეთანხმდა",
  agreed_price_by: "ფასი შეცვალა", agreed_price_reason: "ფასის მიზეზი",
  order_status: "შეკვეთის სტატუსი",
  line_total: "ჯამი", subtotal: "ჯამი", delivery_cost: "მიწოდება",
  total: "სულ", amount: "თანხა", refund_amount: "დასაბრუნებელი თანხა",
  price: "ფასი", priced: "ფასიანი",
  status: "სტატუსი", payment_method: "გადახდის ფორმა",
  payment_status: "გადახდის სტატუსი", provider: "პროვაიდერი",
  provider_reference: "პროვაიდერის ნომერი", method: "მეთოდი",
  reason: "მიზეზი", cancelled_reason: "გაუქმების მიზეზი", note: "შენიშვნა",
  contact_name: "კლიენტი", first_name: "სახელი", last_name: "გვარი",
  phone: "ტელეფონი", email: "ელფოსტა",
  delivery_city: "ქალაქი", delivery_address: "მისამართი",
  consultant_name: "კონსულტანტი", consultant_email: "კონსულტანტის ელფოსტა",
  created_at: "შექმნილია", paid_at: "გადახდილია", changed_at: "როდის",
  changed_by: "ვინ შეცვალა", consultant: "კონსულტანტი",
  entity_type: "ობიექტი", entity_id: "ობიექტის კოდი", action: "ქმედება",
  field: "ველი", old_value: "იყო", new_value: "გახდა", subject: "რა",
  is_visible: "ხილული", is_active: "აქტიური", corrected: "შესწორებული",
  processed_by: "ვინ დაამუშავა", warehouse_name: "საწყობი", apex_quantity: "APEX რაოდენობა",
  reserved: "რეზერვი", available: "ხელმისაწვდომი",
  phone_verified_at: "ნომერი დადასტურდა", orders_count: "შეკვეთები",
  notifications_consent_at: "თანხმობა შეტყობინებებზე",
};

/** A value Excel can hold: a number stays a number, everything else is text. */
function cell(value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? "დიახ" : "არა";
  if (typeof value === "string") {
    // PostgREST returns numerics as strings; keep money and counts numeric so
    // the owner can total a column in Excel instead of retyping it
    if (/^-?\d+(\.\d+)?$/.test(value) && value.length < 15) return Number(value);
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => String(v)).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * Flattens one embedded resource level — `orders(order_number)` arrives as a
 * nested object and would otherwise be exported as JSON in a cell.
 */
function flatten(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        out[`${key}.${k}`] = v;
      }
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function headerFor(key: string): string {
  if (HEADERS[key]) return HEADERS[key];
  const [outer, inner] = key.split(".");
  if (inner && HEADERS[inner]) return HEADERS[inner];
  return key;
}

/** How many rows one export may hold before it is refused rather than cut. */
export const EXPORT_ROW_LIMIT = 50_000;

export class ExportTooBig extends Error {}

/** The sheet for one table, ready for `xlsxFile`. */
export async function exportSheet(id: ExportId): Promise<XlsxSheet> {
  const spec = EXPORTS[id];
  const raw = spec.load
    ? await spec.load()
    : await selectAllAdmin<Record<string, unknown>>(spec.path!, spec.order!);

  if (raw.length > EXPORT_ROW_LIMIT) {
    throw new ExportTooBig(
      `${raw.length} სტრიქონია — ერთ ფაილში ${EXPORT_ROW_LIMIT}-მდე ჩადის. `
      + "გაფილტრეთ და სცადეთ თავიდან.",
    );
  }

  const rows = raw.map(flatten);
  // the union of every row's keys, in first-seen order: a row with a null
  // embedded resource must not shorten the table
  const keys: string[] = [];
  for (const row of rows) {
    for (const key of Object.keys(row)) if (!keys.includes(key)) keys.push(key);
  }
  /**
   * An empty table still exports its headings.
   *
   * Found by exporting a shop with no payments yet: the file opened as a
   * single nameless column, which reads as „the export is broken" rather than
   * „there is nothing here". The column names are taken from the query's own
   * `select=` list, which is the only place they exist when no row does.
   */
  if (keys.length === 0 && spec.path) {
    const select = /select=([^&]+)/.exec(spec.path)?.[1] ?? "";
    // `orders(order_number,contact_name)` names two columns, not one called
    // „orders" — the same shape `flatten` produces when rows do exist
    for (const match of select.matchAll(/([a-z_]+)\(([^)]*)\)|([a-z_*]+)/gi)) {
      const [, outer, inner, plain] = match;
      if (plain && plain !== "*" && !keys.includes(plain)) keys.push(plain);
      if (outer && inner) {
        for (const field of inner.split(",")) {
          const name = `${outer}.${field.split("(")[0].trim()}`;
          if (field.trim() && !keys.includes(name)) keys.push(name);
        }
      }
    }
  }

  /**
   * A table with no rows and no column list of its own still has to open as
   * something a person understands. One titled column saying so beats a
   * nameless empty one, which reads as a broken export.
   */
  if (keys.length === 0) {
    return { name: spec.label, headers: ["ჩანაწერი ჯერ არ არის"], rows: [] };
  }

  return {
    name: spec.label,
    headers: keys.map(headerFor),
    rows: rows.map((row) => keys.map((key) => cell(row[key]))),
  };
}
