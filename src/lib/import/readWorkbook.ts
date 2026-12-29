import type { Sheet } from "./parse";

/**
 * Reads an uploaded workbook into a single 2-D array.
 *
 * Every sheet is read, not just the first: the owner's price list splits the
 * active range ("Price List Updated") from the discontinued one
 * ("KK -Discountinued"), and both carry MTO/MTS. Sheets after the first are
 * appended with their header rows intact — the parser locates the header per
 * block and skips repeats, and a SKU seen twice is reported as a duplicate
 * with the first occurrence winning.
 *
 * CSV is parsed here; XLSX is handed to SheetJS, loaded from a CDN on demand so
 * the public bundle never carries a spreadsheet parser it does not use.
 */

const XLSX_CDN = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";

type XlsxGlobal = {
  read: (data: ArrayBuffer, opts: { type: string }) => {
    SheetNames: string[];
    Sheets: Record<string, unknown>;
  };
  utils: { sheet_to_json: (ws: unknown, opts: { header: 1; raw: boolean; defval: string; blankrows?: boolean; range?: string }) => Sheet };
};

let loader: Promise<XlsxGlobal> | null = null;

function loadXlsx(): Promise<XlsxGlobal> {
  const w = window as unknown as { XLSX?: XlsxGlobal };
  if (w.XLSX) return Promise.resolve(w.XLSX);
  if (loader) return loader;
  loader = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = XLSX_CDN;
    s.async = true;
    s.onload = () => (w.XLSX ? resolve(w.XLSX) : reject(new Error("XLSX ვერ ჩაიტვირთა")));
    s.onerror = () => reject(new Error("XLSX ბიბლიოთეკის ჩატვირთვა ვერ მოხერხდა"));
    document.head.appendChild(s);
  });
  return loader;
}

/** Minimal RFC-4180 CSV split that tolerates quoted commas and semicolons. */
export function parseCsv(text: string): Sheet {
  const delimiter = (text.split("\n")[0].match(/;/g)?.length ?? 0) >
                    (text.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: Sheet = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.length > 0);
}

export type WorkbookRead = {
  sheet: Sheet;
  /** the sheet the rows came from, when only one was read */
  sheetName?: string;
  /** sheets deliberately not read */
  skipped: string[];
};

/**
 * `all` concatenates every sheet, which the MTS/MTO list needs because its
 * active and discontinued ranges both carry the MTO/MTS column.
 *
 * `first` reads only the opening sheet. Pricing uses this: the owner's price
 * workbook trails `Shipment` sheets whose figures disagree with the main sheet
 * for 18 articles, so merging them would make the published price depend on
 * which row happened to be seen first. The skipped names are reported so the
 * preview can say plainly what was ignored.
 */
export async function readWorkbookDetailed(
  file: File,
  mode: "all" | "first" = "all",
): Promise<WorkbookRead> {
  if (/\.csv$/i.test(file.name)) {
    return { sheet: parseCsv(await file.text()), skipped: [] };
  }
  const xlsx = await loadXlsx();
  const wb = xlsx.read(await file.arrayBuffer(), { type: "array" });
  const names = mode === "first" ? wb.SheetNames.slice(0, 1) : wb.SheetNames;
  const out: Sheet = [];
  for (const name of names) {
    const rows = xlsx.utils.sheet_to_json(wb.Sheets[name], {
      header: 1, raw: false, defval: "",
    });
    for (const r of rows) out.push(r);
  }
  return {
    sheet: out,
    sheetName: names[0]?.trim(),
    skipped: wb.SheetNames.slice(names.length).map((n) => n.trim()),
  };
}

export async function readWorkbook(file: File): Promise<Sheet> {
  return (await readWorkbookDetailed(file, "all")).sheet;
}

/** Preserve sheet boundaries for Product Master. Other importers keep their existing modes. */
export async function readNamedWorkbook(file: File): Promise<{name:string;sheet:Sheet}[]> {
  if (/\.csv$/i.test(file.name)) return [{name:"Product Master",sheet:parseCsv(await file.text())}];
  const xlsx=await loadXlsx();
  const wb=xlsx.read(await file.arrayBuffer(),{type:"array"});
  return wb.SheetNames.map(name=>{
    const ws=wb.Sheets[name] as {"!ref"?:string};
    const end=ws["!ref"]?.split(":").at(-1);
    // SheetJS defaults to the used range. Anchor it to A1 so original Excel
    // coordinates remain correct even with leading blank rows or columns.
    return {name,sheet:end?xlsx.utils.sheet_to_json(ws,{header:1,raw:false,defval:"",blankrows:true,range:"A1:"+end}):[]};
  });
}
