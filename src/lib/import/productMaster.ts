import type { Sheet } from "./parse";
import { isSampleIdentifier } from "./sample-row";
import type { WorkbookLocations } from "./master-import-errors";


/**
 * Reads a Product Master workbook into rows the importer can stage.
 *
 * Deliberately separate from the price/stock parsers: those two files are the
 * owner's own exports with fixed Georgian headers, while this one is a template
 * we define (§8). Keeping them apart means a change to the Product Master
 * template cannot disturb an import of prices.
 *
 * Barcode is the sole commercial lookup key. Artic and grouping code are
 * independent optional values. Legacy SKU/APEX templates are not accepted.
 */

/**
 * One parsed spreadsheet line, on its way to staging.
 *
 * Declared here rather than in `master-import.ts` because that module is
 * `server-only` (it holds the service-role path) and this parser runs in the
 * admin's browser. Importing a type across that line pulls the whole module
 * into the client bundle — the build refuses, which is how the same mistake
 * was caught with the catalogue and again with the request statuses.
 */
export type MasterRow = {
  rowNumber: number;
  barcode?: string | null;
  artic?: string | null;
  groupingCode?: string | null;
  /** Explicit ERP lookup; legacy groupingCode alone remains metadata. */
  secondaryCode?: string | null;
  componentBarcode?: string | null;
  componentQuantity?: string | null;
  name?: string | null;
  subtitle?: string | null;
  description?: string | null;
  brand?: string | null;
  material?: string | null;
  colour?: string | null;
  category?: string | null;
  subcategories?: string[] | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  isVisible?: boolean | null;
  isActive?: boolean | null;
  nameEn?: string | null;
  subtitleEn?: string | null;
  descriptionEn?: string | null;
  colourEn?: string | null;
  collection?: string | null;
  size?: string | null;
  variantGroup?: string | null;
  badge?: string | null;
  badgeEn?: string | null;
  raw?: Record<string, string>;
};

export const MASTER_FIELDS = {
  barcode: ["barcode", "შტრიხკოდი"],
  artic: ["artic", "artic code", "არტიკული"],
  groupingCode: ["grouping_code", "grouping code", "დაჯგუფების კოდი"],
  secondaryCode: ["secondary code","secondary_code","secondary_barcode","erp secondary code","erp დამატებითი კოდი"],
  componentBarcode: ["component barcode", "component_barcode", "კომპონენტის შტრიხკოდი"],
  componentQuantity: ["required quantity", "required_quantity", "საჭირო რაოდენობა"],
  name: ["name ka", "name", "დასახელება", "სახელი", "product name", "name_ka", "наименование"],
  subtitle: ["subtitle ka", "subtitle_ka", "subtitle", "ქვესათაური", "short description", "მოკლე აღწერა"],
  description: ["description ka", "description", "აღწერა", "description_ka", "full description"],
  brand: ["brand", "ბრენდი", "marka"],
  material: ["material", "მასალა", "malzeme"],
  colour: ["colour ka", "color ka", "colour_ka", "color", "colour", "ფერი", "renk"],
  category: ["category", "კატეგორია", "kategori"],
  subcategories: ["subcategory", "subcategories", "ქვეკატეგორია", "ქვეკატეგორიები"],
  seoTitle: ["seo title", "seo_title", "seo სათაური"],
  seoDescription: ["seo description", "seo_description", "seo აღწერა"],
  isVisible: ["visible", "is_visible", "ხილული", "გამოჩენა"],
  isActive: ["active", "is_active", "აქტიური"],
  nameEn: ["name en","name_en","english name","დასახელება en"],
  subtitleEn: ["subtitle en","subtitle_en","english subtitle","ქვესათაური en"],
  descriptionEn: ["description en","description_en","english description","აღწერა en"],
  colourEn: ["colour en","color en","colour_en","color_en","ფერი en"],
  collection: ["collection","კოლექცია"],
  size: ["size","ზომა","dimensions"],
  variantGroup: ["variant group","variant_group","ვარიანტის ჯგუფი"],
  badge: ["badge","badge_ka","ბეჯი"],
  badgeEn: ["badge en","badge_en","ბეჯი en"],
} as const;

export type MasterField = keyof typeof MASTER_FIELDS;

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

const TRUE_WORDS = new Set(["1", "true", "yes", "y", "დიახ", "ki", "ჩართული", "visible", "x"]);
const FALSE_WORDS = new Set(["0", "false", "no", "n", "არა", "გამორთული", "hidden"]);

export function boolOrNull(raw: string): boolean | null {
  const v = norm(raw);
  if (!v) return null;
  if (TRUE_WORDS.has(v)) return true;
  if (FALSE_WORDS.has(v)) return false;
  return null;
}

export type MasterSheetParse = {
  rows: MasterRow[];
  /** which spreadsheet column each field was found in, for the admin to check */
  mapping: Partial<Record<MasterField, string>>;
  missingRequired: boolean;
  headerRow: number;
  skipped: number;
  error?: string;
  /** Original workbook cell coordinates, kept in the browser only. */
  locations?: WorkbookLocations;
};

/**
 * Finds the header row and maps the columns.
 *
 * The header is the first row that carries a recognisable Barcode column: owner
 * files routinely open with a title row, a logo row or a blank one, and
 * assuming row 1 is the header is how an import reads a company name as a
 * product.
 */
export function parseProductMasterSheet(sheet: Sheet): MasterSheetParse {
  const fields = Object.entries(MASTER_FIELDS) as [MasterField, readonly string[]][];

  let headerRow = -1;
  let columns: Partial<Record<MasterField, number>> = {};

  for (let i = 0; i < Math.min(sheet.length, 30); i += 1) {
    const row = sheet[i] ?? [];
    const found: Partial<Record<MasterField, number>> = {};
    for (const [field, aliases] of fields) {
      const idx = row.findIndex((cell) => aliases.includes(norm(cell) as never));
      if (idx !== -1) found[field] = idx;
    }
    if (found.barcode !== undefined) {
      const legacy = new Set(["sku","item id","itemid","კოდი","product code","ბარკოდი","apex","apex code","apex კოდი","apex product code","apexproductcode","apex_product_code"]);
      if(row.some(c=>legacy.has(norm(c))) || fields.some(([field,aliases])=>["barcode","artic","groupingCode","secondaryCode","componentBarcode","componentQuantity"].includes(field)&&row.filter(c=>aliases.includes(norm(c) as never)).length>1))
        return {rows:[],mapping:{},missingRequired:true,headerRow:i+1,skipped:0,error:"გამოიყენეთ ახალი შაბლონი — ძველი ან განმეორებული კოდის სვეტები დაუშვებელია."};
      headerRow = i;
      columns = found;
      break;
    }
  }

  if (headerRow === -1) {
    return { rows: [], mapping: {}, missingRequired: true, headerRow: -1, skipped: 0 };
  }

  const header = sheet[headerRow] ?? [];
  const mapping: Partial<Record<MasterField, string>> = {};
  for (const [field, idx] of Object.entries(columns) as [MasterField, number][]) {
    mapping[field] = String(header[idx] ?? `#${idx + 1}`);
  }

  const cell = (row: Sheet[number], field: MasterField): string => {
    const idx = columns[field];
    if (idx === undefined) return "";
    return String(row[idx] ?? "").trim();
  };

  const rows: MasterRow[] = [];
  let skipped = 0;

  for (let i = headerRow + 1; i < sheet.length; i += 1) {
    const row = sheet[i] ?? [];
    // a wholly empty line is spreadsheet padding, not a rejected product
    if (row.every((c) => String(c ?? "").trim() === "")) { skipped += 1; continue; }

    // Code cells retain their exact text. Invalid whitespace is rejected by the server.
    const code = (field:MasterField) => columns[field]===undefined ? null : String(row[columns[field]!]??"") || null;
    const barcode = code("barcode");
    /**
     * The downloadable sample's own row, skipped by name — never staged,
     * never reported as a problem. See `sample-row.ts`: this import is the
     * reason that refusal exists, because an identifier it does not know is
     * CREATED rather than rejected.
     */
    if (isSampleIdentifier(barcode ?? "") || /^EXAMPLE-/i.test(barcode ?? "")) { skipped += 1; continue; }

    const subs = cell(row, "subcategories")
      .split(/[,;|]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    rows.push({
      rowNumber: i + 1,
      barcode,
      artic: code("artic"),
      groupingCode: code("groupingCode"),
      secondaryCode: code("secondaryCode"),
      componentBarcode: code("componentBarcode"),
      componentQuantity: code("componentQuantity"),
      name: cell(row, "name") || null,
      subtitle: cell(row, "subtitle") || null,
      description: cell(row, "description") || null,
      brand: cell(row, "brand") || null,
      material: cell(row, "material") || null,
      colour: cell(row, "colour") || null,
      category: cell(row, "category").trim().toLowerCase() || null,
      subcategories: subs.length ? subs : null,
      seoTitle: cell(row, "seoTitle") || null,
      seoDescription: cell(row, "seoDescription") || null,
      isVisible: boolOrNull(cell(row, "isVisible")),
      isActive: boolOrNull(cell(row, "isActive")),
      nameEn: cell(row, "nameEn") || null,
      subtitleEn: cell(row, "subtitleEn") || null,
      descriptionEn: cell(row, "descriptionEn") || null,
      colourEn: cell(row, "colourEn") || null,
      collection: cell(row, "collection") || null,
      size: cell(row, "size") || null,
      variantGroup: cell(row, "variantGroup") || null,
      badge: cell(row, "badge") || null,
      badgeEn: cell(row, "badgeEn") || null,
    });
  }

  return { rows, mapping, missingRequired: false, headerRow: headerRow + 1, skipped };
}
