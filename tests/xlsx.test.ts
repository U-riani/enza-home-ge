import { inflateRawSync, unzipSync } from "node:zlib";
import {
  SHEET_NAME_MAX, XLSX_CONTENT_TYPE, cellRef, crc32, sheetName, xlsxFile,
  xlsxFilename, xmlText,
} from "@/lib/xlsx";

/**
 * The workbook writer (owner's rule, 2026-11-14: the admin exports Excel and
 * nothing else).
 *
 * Written rather than installed, so it has to be tested as a format and not
 * only as code. The round trip through a real reader lives in the verify
 * step — openpyxl opens the file — and what is checked here is everything
 * that would make that reader refuse it:
 *
 *   · the five parts Excel requires, by name;
 *   · a CRC32 that matches the standard vector, because every unzip checks it
 *     and a wrong one makes the file „corrupt" with no other symptom;
 *   · XML that cannot be broken by a product name. A single control character
 *     from a pasted description makes the whole workbook unopenable — Excel
 *     reports „unreadable content" and repairs it by deleting the sheet.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- the archive -----------------------------------------------------
const file = xlsxFile([{ name: "ტესტი", headers: ["ა", "ბ"], rows: [["x", 1]] }]);
const bytes = Buffer.from(file);

check("it is a zip", bytes.subarray(0, 4).toString("hex"), "504b0304");
check("it ends with the central directory record",
  bytes.subarray(bytes.length - 22, bytes.length - 18).toString("hex"), "504b0506");

/** The part names, read out of the local headers. */
const names: string[] = [];
for (let i = 0; i < bytes.length - 4; i++) {
  if (bytes.readUInt32LE(i) === 0x04034b50) {
    const len = bytes.readUInt16LE(i + 26);
    names.push(bytes.subarray(i + 30, i + 30 + len).toString("utf8"));
  }
}
check("every part Excel requires is present", names, [
  "[Content_Types].xml", "_rels/.rels", "xl/workbook.xml",
  "xl/_rels/workbook.xml.rels", "xl/worksheets/sheet1.xml",
]);

/** The first part, inflated and checked against its own CRC. */
const firstLen = bytes.readUInt16LE(26);
const firstComp = bytes.readUInt32LE(18);
const body = bytes.subarray(30 + firstLen, 30 + firstLen + firstComp);
const inflated = unzipSync(Buffer.concat([
  Buffer.from([0x78, 0x9c]), body, Buffer.alloc(4),
]).subarray(0, 2 + body.length), { finishFlush: 2 });
check("the stored CRC matches the part's own bytes",
  crc32(new Uint8Array(inflated)), bytes.readUInt32LE(14));
check("the first part really is the content types",
  inflated.toString("utf8").includes("spreadsheetml.sheet.main+xml"), true);

// ---- the primitives --------------------------------------------------
check("crc32 matches the standard vector",
  crc32(new TextEncoder().encode("123456789")).toString(16), "cbf43926");
check("columns keep counting past Z",
  [cellRef(0, 1), cellRef(25, 1), cellRef(26, 1), cellRef(51, 2), cellRef(701, 9)],
  ["A1", "Z1", "AA1", "AZ2", "ZZ9"]);

check("the characters Excel refuses in a tab name are removed",
  sheetName("a/b\\c:d?e*f[g]h"), "a b c d e f g h");
check("a tab name is cut to Excel's limit",
  sheetName("ა".repeat(40)).length, SHEET_NAME_MAX);
check("an empty tab name still produces a workbook", sheetName("   "), "Sheet1");

check("XML's own characters are escaped",
  xmlText(`a&b<c>d"e'f`), "a&amp;b&lt;c&gt;d&quot;e&apos;f");
check("🔴 a control character is removed, not escaped",
  xmlText("სკამი\u0007\u0000ლურჯი"), "სკამილურჯი");
check("a newline and a tab survive — they are legal and meaningful",
  xmlText("ა\nბ\tგ"), "ა\nბ\tგ");

// ---- the cells -------------------------------------------------------
/** The worksheet XML, read back out of the archive. */
function sheetXml(rows: (string | number | null)[][]): string {
  const f = Buffer.from(xlsxFile([{ name: "s", headers: ["h"], rows }]));
  const parts: Buffer[] = [];
  for (let i = 0; i < f.length - 4; i++) {
    if (f.readUInt32LE(i) === 0x04034b50) {
      const nameLen = f.readUInt16LE(i + 26);
      const compLen = f.readUInt32LE(i + 18);
      const name = f.subarray(i + 30, i + 30 + nameLen).toString("utf8");
      if (name.startsWith("xl/worksheets/")) {
        const raw = f.subarray(i + 30 + nameLen, i + 30 + nameLen + compLen);
        parts.push(inflateRawSync(raw));
      }
    }
  }
  return parts.map((b) => b.toString("utf8")).join("");
}

check("a number is written as a number, with no text type",
  /<c r="A2"><v>42<\/v><\/c>/.test(sheetXml([[42]])), true);
check("text is written inline, so no shared-strings table is needed",
  sheetXml([["x"]]).includes('<c r="A2" t="inlineStr">'), true);
check("🔴 a number Excel cannot hold becomes text, never a silent zero",
  sheetXml([[NaN]]).includes("<v>NaN</v>"), false);
check("…and says so in the cell", sheetXml([[NaN]]).includes("NaN"), true);
check("an empty cell is left out rather than written as an empty string",
  sheetXml([["", null]]).includes('r="2"') && !sheetXml([["", null]]).includes('r="A2"'),
  true);
check("padding a value is preserved for Excel",
  sheetXml([["  x"]]).includes('xml:space="preserve"'), true);
check("an empty workbook is still a valid file",
  Buffer.from(xlsxFile([])).subarray(0, 4).toString("hex"), "504b0304");
check("the same table twice gives the same bytes",
  Buffer.from(xlsxFile([{ name: "s", headers: ["a"], rows: [["x"]] }])).toString("hex"),
  Buffer.from(xlsxFile([{ name: "s", headers: ["a"], rows: [["x"]] }])).toString("hex"));

// ---- what the browser is told ----------------------------------------
check("the content type is the one Excel registers",
  XLSX_CONTENT_TYPE,
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
check("the filename is dated and always .xlsx",
  /^enza-orders-\d{4}-\d{2}-\d{2}\.xlsx$/.test(xlsxFilename("orders")), true);
check("a filename cannot carry a path or a quote",
  xlsxFilename('../../etc "x"').includes("/") === false
    && xlsxFilename('../../etc "x"').includes('"') === false, true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
