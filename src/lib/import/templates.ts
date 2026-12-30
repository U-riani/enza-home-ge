import { MASTER_FIELDS } from "./productMaster";
import { PRICE_COLUMNS } from "./price";
import { FEED_FIELDS } from "./stockFeed";
import { BULK_COLUMNS } from "@/lib/bulk-import";
import { PHOTO_COLUMNS } from "@/lib/photo-import";
import { SAMPLE_ID } from "./sample-row";
import type { Permission } from "@/lib/admin-roles";

export { SAMPLE_ID, isSampleIdentifier } from "./sample-row";

/**
 * The Excel samples the panel hands out, one per import screen (owner's
 * request, 2026-11-21).
 *
 * 🔴 WHY A GENERATOR AND NOT A FILE IN `public/`. There already was one
 * template, `public/templates/product-master-template.xlsx` — a binary checked
 * in beside the code, with nothing tying its headers to the parser that has to
 * read them. It was deleted when this module replaced it (2026-11-21), so do
 * not go looking for it. A column renamed in `MASTER_FIELDS` would have left the owner's
 * staff filling in a sheet the importer no longer understands, and no test
 * could have noticed: nothing reads a binary. Here every header is declared
 * next to the alias it has to match, `templateSheet()` builds the rows, and
 * `tests/import-templates.test.ts` runs each sample through the REAL parser and
 * fails if a single column stops resolving.
 *
 * 🔴 AND WHY THE SAMPLE ROW CANNOT BE IMPORTED. The Product Master import
 * CREATES a product for an identifier it does not know (hidden, per its own
 * README) — so a sample row left in the file by a hurried colleague would
 * invent a product in the catalogue, and in the price import it would be a
 * price nobody can explain. Every sample row therefore carries `SAMPLE_ID` in
 * its identifier column, and all five parsers skip that row by name. It is not
 * „unlikely to match", it is refused.
 */

/**
 * The column the note lives in.
 *
 * No parser claims it — asserted in the tests for all five, because an
 * accidental claim would put prose where a price belongs.
 */
export const NOTE_HEADER = "შენიშვნა";
export const NOTE_TEXT = "ეს სტრიქონი ნიმუშია — ჩაანაცვლეთ თქვენი მონაცემებით ან წაშალეთ.";

export type TemplateColumn = {
  /** exactly as it must appear in the sheet */
  header: string;
  /** the filled-in example */
  sample: string;
  /** shown in the panel's column list */
  note?: string;
};

export type ImportTemplate = {
  /** where the download button sits */
  id: TemplateKind;
  /** the screen's own name, so the file says where it came from */
  title: string;
  fileName: string;
  /** the sheet's name inside the workbook */
  sheetName: string;
  columns: TemplateColumn[];
  /** one line under the button */
  hint: string;
};

export type TemplateKind = "product-master" | "bulk" | "pricing" | "stock-feed" | "photos";

/**
 * Asserts at build time that a header is one the parser's aliases accept.
 *
 * The alias tables are `as const`, so this is a type error rather than a
 * comment: a header that no longer matches cannot be written here. The runtime
 * test still exists, because an alias table can be matched exactly in one
 * parser and by prefix in another.
 */
const headerOf = <T extends readonly string[]>(aliases: T, header: string): string => {
  const normalised = header.trim().toLowerCase().replace(/\s+/g, " ");
  if (!aliases.includes(normalised)) {
    throw new Error(`template header „${header}" is not an alias the parser accepts`);
  }
  return header;
};

const bulkAliases = (key: string): readonly string[] =>
  BULK_COLUMNS.find((c) => c.key === key)?.aliases ?? [];

/**
 * Which permission a sample belongs to — the one the screen that offers it
 * checks, so a person who may not run an import is not handed its shape.
 *
 * Here rather than in `/api/admin/templates/route.ts` for the reason the
 * export registry gives: a computed permission is only safe when the mapping
 * itself is asserted, and a route is not importable by a test.
 * `tests/import-templates.test.ts` checks every entry against the route that
 * actually consumes that file.
 */
export const TEMPLATE_PERMISSION: Record<TemplateKind, Permission> = {
  "product-master": "catalogue.import",
  bulk: "catalogue.edit",
  pricing: "pricing.publish",
  "stock-feed": "stock.sync",
  photos: "catalogue.edit",
};

export const TEMPLATES: Record<TemplateKind, ImportTemplate> = {
  /**
   * Product Master — the catalogue's text, and the only import that may create
   * a product. One column is required (`არტიკული`); an empty cell leaves what
   * is already stored alone, which is why the sample fills every column: a
   * colleague who wants to change one field deletes the others.
   */
  "product-master": {
    id: "product-master",
    title: "პროდუქტების მართვა (Product Master)",
    fileName: "product-master-ნიმუში.xlsx",
    sheetName: "Product Master",
    hint: "ერთი სტრიქონი თითო ვარიანტზე ERP დამატებითი კოდით; ზუსტი კომპონენტების მოძიება და პრევიუ. ხელით განსაზღვრული შემადგენლობაც მხარდაჭერილია.",
    columns: [
      { header: headerOf(MASTER_FIELDS.barcode, "შტრიხკოდი"), sample: SAMPLE_ID, note: "სავალდებულო — ტექსტი, მაქსიმუმ 60 სიმბოლო" },
      { header: headerOf(MASTER_FIELDS.artic, "არტიკული"), sample: "ART-001", note: "არჩევითი — დამოუკიდებელი ERP არტიკული" },
      { header: headerOf(MASTER_FIELDS.groupingCode, "დაჯგუფების კოდი"), sample: "GROUP-001", note: "არჩევითი — ძველი დაჯგუფება; ავტომატურად არ იძებნება" },
      { header: headerOf(MASTER_FIELDS.secondaryCode, "ERP დამატებითი კოდი"), sample: "GROUP-001", note: "ERP ჯგუფის ზუსტი კოდი; ავტომატური შემადგენლობა, თუ კომპონენტები ცარიელია" },
      { header: headerOf(MASTER_FIELDS.componentBarcode, "კომპონენტის შტრიხკოდი"), sample: "ERP-BARCODE-001", note: "შემადგენლობისთვის — ERP-ში არსებული კომპონენტის ზუსტი კოდი, არა პროდუქტის შტრიხკოდი" },
      { header: headerOf(MASTER_FIELDS.componentQuantity, "საჭირო რაოდენობა"), sample: "1", note: "შემადგენლობისთვის — მთელი რიცხვი 1–10000, თითო დასრულებულ პროდუქტზე" },
      { header: headerOf(MASTER_FIELDS.name, "დასახელება"), sample: "SOMNI საწოლის თავი 160 სმ" },
      { header: headerOf(MASTER_FIELDS.subtitle, "ქვესათაური"), sample: "ნაცრისფერი ხავერდი" },
      { header: headerOf(MASTER_FIELDS.description, "აღწერა"), sample: "რბილი საწოლის თავი ხავერდის გადაწევით, 160 სმ სიგანის საწოლისთვის." },
      { header: headerOf(MASTER_FIELDS.brand, "ბრენდი"), sample: "Enza Home" },
      { header: headerOf(MASTER_FIELDS.material, "მასალა"), sample: "ხე / ხავერდი" },
      { header: headerOf(MASTER_FIELDS.colour, "ფერი"), sample: "ნაცრისფერი" },
      { header: headerOf(MASTER_FIELDS.category, "კატეგორია"), sample: "bedroom", note: "მხოლოდ სლაგი: soft, bedroom, dining, youth, mattress, textile, rugs, lighting, accessories, extra" },
      { header: headerOf(MASTER_FIELDS.subcategories, "ქვეკატეგორია"), sample: "beds", note: "რამდენიმე — მძიმით: beds; nightstands" },
      { header: headerOf(MASTER_FIELDS.seoTitle, "SEO სათაური"), sample: "SOMNI საწოლის თავი 160 სმ | ენზა ჰოუმი" },
      { header: headerOf(MASTER_FIELDS.seoDescription, "SEO აღწერა"), sample: "ხავერდის საწოლის თავი 160 სმ საწოლისთვის. ზომები, მასალა და მარაგი — ენზა ჰოუმი." },
      { header: headerOf(MASTER_FIELDS.nameEn, "დასახელება EN"), sample: "SOMNI headboard", note: "არჩევითი — მაქსიმუმ 200 სიმბოლო" },
      { header: headerOf(MASTER_FIELDS.subtitleEn, "ქვესათაური EN"), sample: "Grey velvet", note: "არჩევითი — მაქსიმუმ 300 სიმბოლო" },
      { header: headerOf(MASTER_FIELDS.descriptionEn, "აღწერა EN"), sample: "Upholstered headboard for a 160 cm bed.", note: "არჩევითი — მაქსიმუმ 4000 სიმბოლო" },
      { header: headerOf(MASTER_FIELDS.colourEn, "ფერი EN"), sample: "Grey", note: "არჩევითი — მაქსიმუმ 120 სიმბოლო" },
      { header: headerOf(MASTER_FIELDS.collection, "კოლექცია"), sample: "SOMNI", note: "არჩევითი — მაქსიმუმ 120 სიმბოლო" },
      { header: headerOf(MASTER_FIELDS.size, "ზომა"), sample: "160x10x120 cm", note: "არჩევითი — მაქსიმუმ 120 სიმბოლო" },
      { header: headerOf(MASTER_FIELDS.variantGroup, "ვარიანტის ჯგუფი"), sample: "somni-headboard", note: "ხელით განსაზღვრული ჯგუფის გასაღები (2–80 სიმბოლო)" },
      { header: headerOf(MASTER_FIELDS.badge, "ბეჯი"), sample: "ახალი", note: "არჩევითი — მაქსიმუმ 40 სიმბოლო" },
      { header: headerOf(MASTER_FIELDS.badgeEn, "ბეჯი EN"), sample: "New", note: "არჩევითი — მაქსიმუმ 40 სიმბოლო" },
      { header: headerOf(MASTER_FIELDS.isVisible, "ხილული"), sample: "არა", note: "დიახ / არა — ახალი პროდუქტი დამალული იქმნება" },
      { header: headerOf(MASTER_FIELDS.isActive, "აქტიური"), sample: "დიახ", note: "დიახ / არა" },
    ],
  },

  /**
   * The full import — text, price and photograph in one file. Its own screen
   * says „check, then apply", and the sample shows the one thing that screen
   * cannot teach: that the price columns belong in the same sheet as the text.
   */
  bulk: {
    id: "bulk",
    title: "სრული იმპორტი",
    fileName: "სრული-იმპორტი-ნიმუში.xlsx",
    sheetName: "სრული იმპორტი",
    hint: "საჭიროა „არტიკული“ (ან „დასახელება“) და სულ მცირე ერთი შესაცვლელი სვეტი. ზედმეტი სვეტები წაშალეთ.",
    columns: [
      { header: headerOf(bulkAliases("sku"), "არტიკული"), sample: SAMPLE_ID, note: "იდენტიფიკატორი — ან „დასახელება“" },
      { header: headerOf(bulkAliases("name_ka"), "დასახელება"), sample: "SOMNI საწოლის თავი 160 სმ" },
      { header: headerOf(bulkAliases("subtitle_ka"), "ქვესათაური"), sample: "ნაცრისფერი ხავერდი" },
      { header: headerOf(bulkAliases("description_ka"), "აღწერა"), sample: "რბილი საწოლის თავი ხავერდის გადაწევით." },
      { header: headerOf(bulkAliases("brand"), "ბრენდი"), sample: "Enza Home" },
      { header: headerOf(bulkAliases("material"), "მასალა"), sample: "ხე / ხავერდი" },
      { header: headerOf(bulkAliases("colour_ka"), "ფერი"), sample: "ნაცრისფერი" },
      { header: headerOf(bulkAliases("size"), "ზომა"), sample: "160x10x120 სმ" },
      { header: headerOf(bulkAliases("badge_ka"), "ბეჯი"), sample: "ახალი" },
      { header: headerOf(bulkAliases("seo_title"), "SEO სათაური"), sample: "SOMNI საწოლის თავი 160 სმ | ენზა ჰოუმი" },
      { header: headerOf(bulkAliases("seo_description"), "SEO აღწერა"), sample: "ხავერდის საწოლის თავი 160 სმ საწოლისთვის." },
      { header: headerOf(bulkAliases("price"), "ფასი"), sample: "1299", note: "ლარი, წერტილით: 1299 ან 1299.50" },
      { header: headerOf(bulkAliases("oldPrice"), "ძველი ფასი"), sample: "1599", note: "გადახაზული ფასი — ფასდაკლების ჩვენებისთვის" },
      { header: headerOf(bulkAliases("photo"), "ფოტო"), sample: "https://example.com/somni-160.jpg", note: "პირდაპირი ბმული სურათზე" },
    ],
  },

  /**
   * Prices. The owner's own price file heads the customer-facing figure
   * `ფასდაკლებული ფასი` and the struck-through one `საწყისი ღირებულება`, so
   * the sample uses those names and not a tidier invention — a template that
   * does not look like the file people already export teaches nothing.
   *
   * The `%` column is left out on purpose: the site recomputes the discount
   * from the two prices, and the parser ignores a percentage it is given.
   */
  pricing: {
    id: "pricing",
    title: "ფასების მართვა",
    fileName: "ფასები-ნიმუში.xlsx",
    sheetName: "ფასები",
    hint: "ფასდაკლების % არ არის საჭირო — საიტი თავად ითვლის ორი ფასიდან.",
    columns: [
      { header: headerOf(PRICE_COLUMNS.sku, "არტიკული"), sample: SAMPLE_ID, note: "სავალდებულო" },
      { header: headerOf(PRICE_COLUMNS.price, "ფასდაკლებული ფასი"), sample: "1299", note: "სავალდებულო — ეს ფასი ჩანს საიტზე" },
      { header: headerOf(PRICE_COLUMNS.oldPrice, "საწყისი ღირებულება"), sample: "1599", note: "გადახაზული ფასი; ცარიელი = ფასდაკლება არ არის" },
    ],
  },

  /**
   * The APEX stock feed. §17 names these four columns exactly, so they are
   * written in its spelling rather than translated: this file's shape has to
   * survive the move from „a file the owner exports" to „what the integration
   * posts", and the columns are the part that does not change.
   */
  "stock-feed": {
    id: "stock-feed",
    title: "მარაგის სინქრონიზაცია (APEX)",
    fileName: "apex-stock-ნიმუში.xlsx",
    sheetName: "Stock",
    hint: "WarehouseCode არჩევითია — ერთსაწყობიანი ფაილისთვის საწყობს პანელში აირჩევთ.",
    columns: [
      { header: headerOf(FEED_FIELDS.product_code, "ProductCode"), sample: SAMPLE_ID, note: "სავალდებულო — APEX კოდი (არა SKU)" },
      { header: headerOf(FEED_FIELDS.warehouse_code, "WarehouseCode"), sample: "WH-01", note: "საწყობის APEX კოდი, როგორც „მარაგის“ გვერდზეა" },
      { header: headerOf(FEED_FIELDS.quantity, "Quantity"), sample: "12", note: "სავალდებულო — მთელი რიცხვი, 0 ან მეტი" },
      { header: headerOf(FEED_FIELDS.updated_at, "UpdatedAt"), sample: "2026-11-21", note: "არჩევითი — მხოლოდ საჩვენებლად" },
    ],
  },

  /** Photographs by link, matched on the identifier or failing that the name. */
  photos: {
    id: "photos",
    title: "პროდუქტების ფოტოები",
    fileName: "ფოტოები-ნიმუში.xlsx",
    sheetName: "ფოტოები",
    hint: "ბმული პირდაპირ სურათზე უნდა მიდიოდეს — Drive-ის ან Dropbox-ის გაზიარების ბმული არ იმუშავებს.",
    columns: [
      { header: headerOf(PHOTO_COLUMNS.sku, "არტიკული"), sample: SAMPLE_ID, note: "იდენტიფიკატორი — ან „დასახელება“" },
      { header: headerOf(PHOTO_COLUMNS.name, "დასახელება"), sample: "SOMNI საწოლის თავი 160 სმ", note: "გამოიყენება, თუ არტიკული არ იცით" },
      { header: headerOf(PHOTO_COLUMNS.url, "ფოტო"), sample: "https://example.com/somni-160.jpg", note: "სავალდებულო" },
    ],
  },
};

/**
 * The rows the download writes: headers, then the one sample.
 *
 * The note column comes last so it cannot sit between two columns a parser
 * resolves by position — nothing does, but a future parser might, and the cost
 * of putting it at the end is nothing.
 */
export function templateSheet(kind: TemplateKind): string[][] {
  const t = TEMPLATES[kind];
  return [
    [...t.columns.map((c) => c.header), NOTE_HEADER],
    [...t.columns.map((c) => c.sample), NOTE_TEXT],
  ];
}
