import {
  DISCONTINUED_STATUSES, EMPTY_COUNTS, INVENTORY_COLUMNS, MASTER_COLUMNS,
  type ImportReport, type RowResult, type RowStatus,
} from "./types";
import type { InventoryRecord } from "@/data/inventory";
import type { MasterRecord, ProductionType } from "@/data/master";

/**
 * Sheet parsing and validation.
 *
 * Input is a plain 2-D array so the caller decides how the workbook was read
 * (SheetJS in the browser, a worker on the server, or a CSV in a test).
 */

export type Sheet = (string | number | boolean | null | undefined)[][];

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function findColumn(header: Sheet[number], aliases: readonly string[]): number {
  const cells = header.map(norm);
  for (const alias of aliases) {
    const i = cells.indexOf(alias);
    if (i !== -1) return i;
  }
  // fall back to a contains-match so "SKU / კოდი" style headers still resolve
  for (const alias of aliases) {
    const i = cells.findIndex((c) => c.includes(alias));
    if (i !== -1) return i;
  }
  return -1;
}

/**
 * The identifier is zero-padded to eight digits in the owner's workbook
 * ("01249754") while the catalogue stores it unpadded ("1249754"). Both sides
 * are normalised through here so the join is stable whichever way a future
 * export formats the column.
 */
export function normaliseSku(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s;
}

/**
 * Finds the header row.
 *
 * The real file stacks a Turkish header on row 1 and an English one on row 2,
 * so the first row is not always the one that resolves. Scans the opening rows
 * and keeps whichever resolves the most required columns.
 */
function findHeaderRow(sheet: Sheet, required: readonly (readonly string[])[]): number {
  let best = 0;
  let bestScore = -1;
  for (let i = 0; i < Math.min(sheet.length, 8); i++) {
    const score = required.reduce(
      (n, aliases) => n + (findColumn(sheet[i] ?? [], aliases) !== -1 ? 1 : 0), 0);
    if (score > bestScore) { bestScore = score; best = i; }
    if (score === required.length) break;
  }
  return best;
}

function baseReport(kind: ImportReport["kind"], fileName: string): ImportReport {
  return {
    kind, fileName, parsedAt: new Date().toISOString(),
    totalRows: 0, counts: { ...EMPTY_COUNTS }, rows: [], rejected: false, errors: [],
  };
}

const TRUEY = new Set(["1", "true", "yes", "evet", "დიახ", "y", "orderable", "x"]);
const FALSEY = new Set(["0", "false", "no", "hayır", "hayir", "არა", "n", ""]);

export type InventoryParse = {
  report: ImportReport;
  records: InventoryRecord[];
};

export function parseInventorySheet(
  sheet: Sheet,
  fileName: string,
  knownSkus: Set<string>,
): InventoryParse {
  const report = baseReport("inventory", fileName);
  const records: InventoryRecord[] = [];
  if (sheet.length < 2) {
    report.rejected = true;
    report.errors.push("ფაილი ცარიელია ან სათაურის მწკრივი აკლია.");
    return { report, records };
  }

  const headerRow = findHeaderRow(sheet, [INVENTORY_COLUMNS.sku, INVENTORY_COLUMNS.quantity]);
  const header = sheet[headerRow];
  const skuCol = findColumn(header, INVENTORY_COLUMNS.sku);
  const qtyCol = findColumn(header, INVENTORY_COLUMNS.quantity);
  const resCol = findColumn(header, INVENTORY_COLUMNS.reserved);
  const whCol = findColumn(header, INVENTORY_COLUMNS.warehouse);
  if (skuCol === -1) report.errors.push("სავალდებულო სვეტი ვერ მოიძებნა: შტრიხკოდი / SKU.");
  if (qtyCol === -1) report.errors.push("სავალდებულო სვეტი ვერ მოიძებნა: live ნაშთი / რაოდენობა.");
  if (report.errors.length) {
    report.rejected = true;
    return { report, records };
  }

  /**
   * A product occupies one row per warehouse, so rows are aggregated rather
   * than deduplicated: a repeated barcode is extra stock in another location,
   * not a duplicate to discard. Sellable stock is on hand minus reserved.
   */
  const agg = new Map<string, { onHand: number; reserved: number; wh: Map<string, { onHand: number; reserved: number }> }>();
  const headerAliases = new Set<string>([...INVENTORY_COLUMNS.sku, ...INVENTORY_COLUMNS.quantity]);

  for (let i = headerRow + 1; i < sheet.length; i++) {
    const raw = sheet[i];
    if (!raw || raw.every((c) => String(c ?? "").trim() === "")) continue;
    if (headerAliases.has(norm(raw[skuCol]))) continue;
    report.totalRows += 1;
    const rowNo = i + 1;
    const sku = normaliseSku(raw[skuCol]);
    const push = (status: RowStatus, message?: string) => {
      report.rows.push({ row: rowNo, sku: sku || null, status, message });
      report.counts[status] += 1;
    };

    if (!sku) { push("invalid", "შტრიხკოდი ცარიელია"); continue; }

    const rawQty = String(raw[qtyCol] ?? "").trim().replace(",", ".");
    const qty = Number(rawQty);
    if (rawQty === "" || !Number.isFinite(qty) || qty < 0 || !Number.isInteger(qty)) {
      push("invalid", `რაოდენობის არასწორი მნიშვნელობა: "${raw[qtyCol] ?? ""}"`);
      continue;
    }

    let reserved = 0;
    if (resCol !== -1) {
      const rawRes = String(raw[resCol] ?? "").trim().replace(",", ".");
      const r = Number(rawRes);
      if (rawRes !== "" && Number.isFinite(r) && r >= 0 && Number.isInteger(r)) reserved = r;
      else if (rawRes !== "") {
        push("invalid", `რეზერვის არასწორი მნიშვნელობა: "${raw[resCol] ?? ""}"`);
        continue;
      }
    }

    if (!knownSkus.has(sku)) { push("unmatched", "ასეთი SKU კატალოგში არ არის"); continue; }

    const entry = agg.get(sku) ?? { onHand: 0, reserved: 0, wh: new Map<string, { onHand: number; reserved: number }>() };
    entry.onHand += qty;
    entry.reserved += reserved;
    const whRaw = whCol !== -1 ? String(raw[whCol] ?? "").trim() : "";
    const whName = whRaw.includes(" - ") ? whRaw.split(" - ").pop()!.trim() : whRaw;
    if (whName) {
      const slot = entry.wh.get(whName) ?? { onHand: 0, reserved: 0 };
      slot.onHand += qty;
      slot.reserved += reserved;
      entry.wh.set(whName, slot);
    }
    const repeat = agg.has(sku);
    agg.set(sku, entry);
    push("updated", repeat ? "დაემატა სხვა საწყობის ნაშთს" : undefined);
  }

  /**
   * Subtraction happens here, once per product, only after every warehouse row
   * has been added up. Doing it per row would charge a single location's
   * reserve against that location's stock and lose the rest.
   */
  for (const [sku, e] of agg) {
    records.push({
      sku,
      quantity: Math.max(0, e.onHand - e.reserved),
      onHand: e.onHand,
      reserved: e.reserved,
      warehouses: [...e.wh.entries()]
        .map(([name, v]) => ({ name, onHand: v.onHand, reserved: v.reserved }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      warehouseStatus: "ok",
    });
  }
  return { report, records };
}

export type MasterParse = {
  report: ImportReport;
  records: MasterRecord[];
};

export function parseMasterSheet(
  sheet: Sheet,
  fileName: string,
  knownSkus: Set<string>,
): MasterParse {
  const report = baseReport("master", fileName);
  const records: MasterRecord[] = [];
  if (sheet.length < 2) {
    report.rejected = true;
    report.errors.push("ფაილი ცარიელია ან სათაურის მწკრივი აკლია.");
    return { report, records };
  }

  const headerRow = findHeaderRow(sheet, [MASTER_COLUMNS.sku, MASTER_COLUMNS.productionType]);
  const header = sheet[headerRow];
  const skuCol = findColumn(header, MASTER_COLUMNS.sku);
  const codeCol = findColumn(header, MASTER_COLUMNS.productCode);
  const orderCol = findColumn(header, MASTER_COLUMNS.orderable);
  const typeCol = findColumn(header, MASTER_COLUMNS.productionType);
  const statusCol = findColumn(header, MASTER_COLUMNS.status);
  if (skuCol === -1) report.errors.push("სავალდებულო სვეტი ვერ მოიძებნა: Item ID / SKU.");
  if (typeCol === -1) report.errors.push("სავალდებულო სვეტი ვერ მოიძებნა: MTO/MTS.");
  if (report.errors.length) {
    report.rejected = true;
    return { report, records };
  }

  // the row under the header may be a second header (Turkish over English)
  let first = headerRow + 1;
  if (findColumn(sheet[first] ?? [], MASTER_COLUMNS.sku) !== -1) first += 1;

  const seen = new Map<string, number>();
  const headerAliases = new Set<string>([
    ...MASTER_COLUMNS.sku, ...MASTER_COLUMNS.productCode, ...MASTER_COLUMNS.productionType,
  ]);
  for (let i = first; i < sheet.length; i++) {
    const raw = sheet[i];
    if (!raw || raw.every((c) => String(c ?? "").trim() === "")) continue;
    // later sheets repeat their own header rows once appended; skip, don't count
    if (headerAliases.has(norm(raw[skuCol]))) continue;
    report.totalRows += 1;
    const rowNo = i + 1;
    const sku = normaliseSku(raw[skuCol]);
    const push = (status: RowStatus, message?: string) => {
      report.rows.push({ row: rowNo, sku: sku || null, status, message });
      report.counts[status] += 1;
    };

    if (!sku) { push("invalid", "Item ID ცარიელია"); continue; }
    if (seen.has(sku)) { push("duplicate", `დუბლიკატი — იხ. მწკრივი ${seen.get(sku)}`); continue; }
    seen.set(sku, rowNo);

    // only rows that match a catalogue product are worth recording: the
    // workbook carries the whole Yataş range, our catalogue is a subset
    if (!knownSkus.has(sku)) { push("unmatched", "ასეთი SKU კატალოგში არ არის"); continue; }

    const typeRaw = norm(raw[typeCol]).toUpperCase();
    let productionType: ProductionType | null = null;
    if (typeRaw === "MTS" || typeRaw.includes("MTS")) productionType = "MTS";
    else if (typeRaw === "MTO" || typeRaw.includes("MTO")) productionType = "MTO";

    const discontinued =
      statusCol !== -1 && DISCONTINUED_STATUSES.has(norm(raw[statusCol]));

    let orderable = productionType !== null && !discontinued;
    if (orderCol !== -1) {
      const o = norm(raw[orderCol]);
      if (TRUEY.has(o)) orderable = productionType !== null;
      else if (FALSEY.has(o)) orderable = false;
    }

    if (!productionType) {
      // no MTS/MTO on this row: record nothing rather than guess a lead time
      push("invalid", `MTO/MTS ცარიელია ან უცნობია: "${raw[typeCol] ?? ""}"`);
      continue;
    }

    const productCode = codeCol !== -1 ? String(raw[codeCol] ?? "").trim() || sku : sku;
    records.push({ sku, productCode, orderable, productionType: orderable ? productionType : null });
    push("updated", discontinued ? "შეწყვეტილი ხაზი — შეკვეთა გამორთულია" : undefined);
  }
  return { report, records };
}

/** Human summary for the import screen. */
export function summarise(report: ImportReport): string[] {
  const c = report.counts;
  return [
    `${report.totalRows} მწკრივი დამუშავდა`,
    `${c.updated} განახლდა`,
    `${c.created} ახალი ჩანაწერი`,
    `${c.unmatched} ვერ დაემთხვა`,
    `${c.duplicate} დუბლიკატი`,
    `${c.invalid} არასწორი მწკრივი`,
  ];
}
