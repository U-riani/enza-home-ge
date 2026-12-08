import { DatasetManager } from "@/components/admin/DatasetManager";
import { TemplateDownload } from "@/components/admin/TemplateDownload";
import { PriceTable } from "@/components/admin/PriceTable";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { priceTable, type PriceTableData } from "@/lib/price-table-admin";
import {
  EMPTY_PRICE_FILTER, filterPriceRows, parsePriceFilter, pricePageOf,
} from "@/lib/price-table";

export const dynamic = "force-dynamic";

/**
 * Prices: the import above, the catalogue below (owner's request, 2026-11-21).
 *
 * 🔴 EVERYTHING ABOVE `PriceTable` IS UNTOUCHED. „მიმდინარე მონაცემები", the
 * Excel upload and its two modes are the screen the owner already knows, and
 * the new section was asked for as an addition rather than a replacement. It
 * carries its own URL parameters (`pq`, `pgroup`, `ppage`) so paging the table
 * cannot disturb the upload, and the page is already `force-dynamic`, so a
 * published correction is on screen on the next render.
 */
export default async function AdminPricing({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "pricing.view")) return <NoPermission />;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.append(key, value);
    else if (Array.isArray(value)) for (const v of value) params.append(key, v);
  }
  const filter = ADMIN_DB_READY ? parsePriceFilter(params) : EMPTY_PRICE_FILTER;

  /**
   * The table is read AFTER the import section is already decided, and a
   * failure here must not take the upload down with it: the owner's way out of
   * a database that cannot be read is often the very import above.
   */
  const EMPTY: PriceTableData = { rows: [], priceError: null };
  const table = ADMIN_DB_READY
    ? await read(priceTable(), EMPTY)
    : { value: EMPTY, error: null };

  const all = filterPriceRows(table.value.rows, filter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold">ფასების მართვა</h1>
        <p className="mt-1 text-[13px] font-light text-black/60">
          ატვირთეთ ფასების Excel, ნახეთ რა შეიცვლება და მხოლოდ შემდეგ დაადასტურეთ.
          დადასტურებამდე საიტზე არაფერი იცვლება.
        </p>
      </div>
      <TemplateDownload kind="pricing" />

      <DatasetManager dataset="pricing" />

      {table.error && <ReadFailure what="ფასების სია" error={table.error} />}
      {!table.error && ADMIN_DB_READY && (
        <PriceTable
          rows={pricePageOf(all, filter)}
          total={all.length}
          filter={filter}
          priceError={table.value.priceError}
          canEdit={can(who.role, "pricing.publish")}
        />
      )}
    </div>
  );
}
