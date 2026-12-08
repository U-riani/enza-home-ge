import { ADMIN_DB_READY, AdminDbError } from "@/lib/admin-db";
import { requirePermission } from "@/lib/staff-admin";
import { EXPORTS, ExportTooBig, exportSheet, type ExportId } from "@/lib/admin-export";
import { XLSX_CONTENT_TYPE, XlsxTooBig, xlsxFile, xlsxFilename } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Every admin table, as an Excel file — and only as an Excel file.
 *
 * The owner's rule of 2026-11-14 is a format rule, so it is kept in one place:
 * this is the only route in the admin that sends a table out, it has exactly
 * one content type, and `tests/export-excel.sh` fails the build if a `.csv`
 * download or a `text/csv` response appears anywhere under the admin again.
 *
 * Each table carries its own permission, checked here — the same permission
 * that decides whether the screen may be opened at all, so an export can
 * never hand somebody a table they cannot see. A SALES account asking for
 * `products` is refused, not quietly given an empty sheet.
 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("table") as ExportId | null;
  const spec = id ? EXPORTS[id] : undefined;
  if (!id || !spec) {
    return new Response("უცნობი ცხრილი.", { status: 400 });
  }

  const gate = await requirePermission(spec.permission);
  if (!gate.ok) return new Response(gate.error, { status: gate.status });
  if (!ADMIN_DB_READY) return new Response("წაკითხვა არ არის კონფიგურირებული.", { status: 503 });

  try {
    const sheet = await exportSheet(id);
    const bytes = xlsxFile([sheet]);
    return new Response(bytes as unknown as BodyInit, {
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": `attachment; filename="${xlsxFilename(id)}"`,
        "Content-Length": String(bytes.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    // a refusal the owner can act on, rather than a download that never starts
    if (err instanceof ExportTooBig || err instanceof XlsxTooBig) {
      return new Response(err.message, { status: 413 });
    }
    return new Response(
      err instanceof AdminDbError ? err.message : "ექსპორტი ვერ მოხერხდა.",
      { status: 503 },
    );
  }
}
