import { deflateRawSync } from "node:zlib";

/**
 * Writes a real .xlsx workbook, with no dependency.
 *
 * The owner's rule (2026-11-14): everything the admin exports is an Excel
 * file, and nothing else. That left three ways to produce one:
 *
 *   · add a spreadsheet library — a new dependency, a new advisory surface,
 *     and ~1 MB of server code for what is, underneath, a zip of five small
 *     XML files;
 *   · build it in the browser with the SheetJS the IMPORT screens already
 *     load from a CDN — then an export fails whenever that CDN is blocked,
 *     and the owner would be told „it did not download" with no reason;
 *   · write the file. An .xlsx IS a zip of XML parts, and Node ships both the
 *     deflate and everything else needed.
 *
 * This is the third. It writes the five parts Excel requires and nothing
 * more — no styles, no shared strings — which keeps it small enough to read
 * in one sitting and to test properly.
 *
 * WHAT IT DELIBERATELY DOES NOT DO: dates. A spreadsheet date is a number
 * plus a format, and a wrong format turns „14/11/2026" into „46 005". Dates
 * are written as the text they already are, which Excel shows exactly as the
 * admin screen does.
 */

export type XlsxSheet = {
  /** the tab name; Excel refuses some characters and anything over 31 chars */
  name: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
};

/** Excel's own limits, so a refusal is ours and explains itself. */
export const SHEET_NAME_MAX = 31;
export const XLSX_MAX_ROWS = 1_048_575;

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
};

/**
 * XML-safe text.
 *
 * The control characters are stripped rather than escaped: XML 1.0 forbids
 * most of them outright, and a single stray one from a pasted product
 * description makes the whole workbook unopenable — Excel reports „unreadable
 * content" and repairs by deleting the sheet.
 */
export function xmlText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[&<>"']/g, (c) => XML_ESCAPES[c]);
}

/** A1, B1 … Z1, AA1 — the column letters Excel addresses cells by. */
export function cellRef(col: number, row: number): string {
  let name = "";
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return `${name}${row}`;
}

/**
 * A tab name Excel will accept.
 *
 * `: \ / ? * [ ]` are refused by Excel itself, and a name over 31 characters
 * makes the file unopenable rather than truncating politely.
 */
export function sheetName(raw: string): string {
  const clean = raw.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim();
  return (clean || "Sheet1").slice(0, SHEET_NAME_MAX);
}

function cellXml(value: string | number | null | undefined, ref: string): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") {
    // a number Excel cannot represent is written as text rather than as a
    // silent 0 — NaN and Infinity have no cell type
    if (!Number.isFinite(value)) {
      return `<c r="${ref}" t="inlineStr"><is><t>${xmlText(String(value))}</t></is></c>`;
    }
    return `<c r="${ref}"><v>${value}</v></c>`;
  }
  const text = xmlText(String(value));
  // `xml:space` or Excel trims a value the admin deliberately padded
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

function sheetXml(sheet: XlsxSheet): string {
  const lines: string[] = [];
  const all = [sheet.headers, ...sheet.rows];
  all.forEach((row, r) => {
    const cells = row.map((v, c) => cellXml(v, cellRef(c, r + 1))).join("");
    lines.push(`<row r="${r + 1}">${cells}</row>`);
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<sheetData>${lines.join("")}</sheetData></worksheet>`;
}

// ---------------------------------------------------------------------
// the zip
// ---------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

type Entry = { name: string; data: Uint8Array };

/**
 * The archive's timestamp, in DOS format.
 *
 * Zero is a legal value that every unzip tolerates and that some strict
 * readers report as a damaged entry, so a real date is written. It is fixed
 * rather than `now`, which makes the same table export to byte-identical
 * bytes — a file that differs on every download cannot be compared.
 */
const DOS_TIME = ((12 << 11) | (0 << 5) | 0) & 0xffff;        // 12:00:00
const DOS_DATE = (((2020 - 1980) << 9) | (1 << 5) | 1) & 0xffff; // 2020-01-01
const DOS_STAMP = ((DOS_DATE << 16) | DOS_TIME) >>> 0;

/**
 * A zip archive, deflated.
 *
 * Written by hand for the same reason as the rest of this file. The fields
 * are the ones every reader needs: local header, central directory, end of
 * central directory. No zip64 — a workbook this admin produces is megabytes,
 * not gigabytes, and `XLSX_MAX_ROWS` is checked before anything is written.
 */
function zip(entries: Entry[]): Uint8Array {
  const chunks: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const body = Buffer.from(entry.data);
    const deflated = deflateRawSync(body);
    const sum = crc32(entry.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);       // version needed
    local.writeUInt16LE(0x0800, 6);   // UTF-8 names
    local.writeUInt16LE(8, 8);        // deflate
    local.writeUInt32LE(DOS_STAMP, 10);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, name, deflated);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);         // version made by
    dir.writeUInt16LE(20, 6);         // version needed
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(DOS_STAMP, 12);
    dir.writeUInt32LE(sum, 16);
    dir.writeUInt32LE(deflated.length, 20);
    dir.writeUInt32LE(body.length, 24);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt32LE(0, 38);         // external attributes
    dir.writeUInt32LE(offset, 42);
    central.push(dir, name);

    offset += local.length + name.length + deflated.length;
  }

  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...chunks, directory, end]));
}

const enc = (s: string) => new TextEncoder().encode(s);

export class XlsxTooBig extends Error {}

/** The workbook, as the bytes a browser downloads. */
export function xlsxFile(sheets: XlsxSheet[]): Uint8Array {
  const list = sheets.length > 0
    ? sheets
    : [{ name: "Sheet1", headers: [], rows: [] } as XlsxSheet];

  for (const s of list) {
    if (s.rows.length > XLSX_MAX_ROWS) {
      throw new XlsxTooBig(
        `ფურცელს ${s.rows.length} სტრიქონი აქვს — Excel-ის ზღვარია ${XLSX_MAX_ROWS}.`,
      );
    }
  }

  const names = list.map((s, i) => sheetName(s.name || `Sheet${i + 1}`));
  const entries: Entry[] = [
    {
      name: "[Content_Types].xml",
      data: enc(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
        + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
        + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
        + `<Default Extension="xml" ContentType="application/xml"/>`
        + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
        + list.map((_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
          .join("")
        + `</Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      data: enc(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
        + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
        + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>`
        + `</Relationships>`,
      ),
    },
    {
      name: "xl/workbook.xml",
      data: enc(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
        + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"`
        + ` xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>`
        + names.map((n, i) =>
            `<sheet name="${xmlText(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")
        + `</sheets></workbook>`,
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: enc(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
        + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
        + list.map((_, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
          .join("")
        + `</Relationships>`,
      ),
    },
    ...list.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: enc(sheetXml(s)),
    })),
  ];

  return zip(entries);
}

export const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** `enza-orders-2026-11-14.xlsx` — one shape for every file the admin sends. */
export function xlsxFilename(what: string): string {
  const stamp = new Date().toISOString().slice(0, 10);
  const slug = what.replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase();
  return `enza-${slug || "export"}-${stamp}.xlsx`;
}
