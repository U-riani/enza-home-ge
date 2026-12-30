import { requirePermission } from "@/lib/staff-admin";
import {
  TEMPLATE_PERMISSION, TEMPLATES, templateSheet, type TemplateKind,
} from "@/lib/import/templates";
import { productFamilyTemplateSheets, localProductFamilyTemplateSheets, localSimpleProductTemplateSheets, secondaryProductTemplateSheets } from "@/lib/import/product-family-workbook";
import { XLSX_CONTENT_TYPE, xlsxFile } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The blank Excel sample for one import screen (owner's request, 2026-11-21).
 *
 * 🔴 BUILT ON THE SERVER, BY THE PROJECT'S OWN WRITER. The first version of
 * this built the workbook in the browser from a CDN copy of SheetJS and fell
 * back to CSV when the CDN was blocked — which broke the owner's own rule of
 * 2026-11-14 that everything leaving this panel is an Excel file, and
 * `tests/export-excel.sh` said so. `src/lib/xlsx.ts` already writes a real
 * .xlsx with no dependency and no network, for exactly this reason, so there
 * is no second way to make one.
 *
 * It still cannot disagree with the parser: the cells come from
 * `templates.ts`, the same module whose headers are asserted against the real
 * parsers at load time and in `tests/import-templates.test.ts`.
 *
 * The file holds no data of the owner's — blank headers and one worked
 * example — but it is gated anyway, with the permission of the screen that
 * offers it: a sample is a description of an import, and a person who may not
 * run that import has no business being handed its shape.
 */
function isKind(value: string | null): value is TemplateKind {
  return value !== null && value in TEMPLATES;
}

export async function GET(req: Request) {
  const kind = new URL(req.url).searchParams.get("kind");
  if (!isKind(kind)) return new Response("უცნობი შაბლონი.", { status: 400 });

  const gate = await requirePermission(TEMPLATE_PERMISSION[kind]);
  if (!gate.ok) return new Response(gate.error, { status: gate.status });

  const template = TEMPLATES[kind];
  const [headers, ...rows] = templateSheet(kind);
  // The real ERP-backed test workbook is only offered against a loopback
  // Supabase environment. Elsewhere keep the non-importable reference sample.
  const origin=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
  const local=origin==="http://127.0.0.1:54321"||origin==="http://localhost:54321";
  const layout=new URL(req.url).searchParams.get("layout");
  if(kind==="product-master"&&layout==="test"&&!local)return new Response("სატესტო ფაილი მხოლოდ ლოკალურ გარემოშია ხელმისაწვდომი.",{status:403});
  const bytes = xlsxFile(kind==="product-master"?(layout==="family"?(local?localProductFamilyTemplateSheets():productFamilyTemplateSheets()):layout==="test"?localSimpleProductTemplateSheets():secondaryProductTemplateSheets()):[{ name: template.sheetName, headers, rows }]);

  /**
   * Two names, because most of these files are called Georgian things.
   * `filename=` is read as latin-1, so the Georgian arrives as mojibake and
   * the browser saves „ფასები-ნიმუში.xlsx" under a line of question marks;
   * `filename*` (RFC 5987) carries the real one and every current browser
   * prefers it. The plain one is an ASCII stand-in rather than a stripped
   * version of the same word, which would leave files named „-.xlsx".
   */
  const utf8Name = `filename*=UTF-8''${encodeURIComponent(template.fileName)}`;

  return new Response(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": XLSX_CONTENT_TYPE,
      "Content-Disposition": `attachment; filename="enza-${kind}-sample.xlsx"; ${utf8Name}`,
      "Content-Length": String(bytes.length),
      "Cache-Control": "no-store",
    },
  });
}
