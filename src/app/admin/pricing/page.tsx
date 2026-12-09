import Link from "next/link";
import { AdminPageHeader, AdminStats, AdminCard, AdminAlert } from "@/components/admin/ui/primitives";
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
  EMPTY_PRICE_FILTER, filterPriceRows, parsePriceFilter, pricePageOf, pricePages, priceFilterParams, discountPercent,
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
  const current = {...filter,page:Math.min(filter.page,pricePages(all.length))};
  const view = params.get("view")==="import"?"import":"prices";
  const valid = ADMIN_DB_READY&&!table.error&&!table.value.priceError;
  const priced=table.value.rows.filter(r=>r.price!==null).length;
  const discounted=table.value.rows.filter(r=>discountPercent(r.price,r.oldPrice)!==null).length;
  return <div className="ad-page">
    <AdminPageHeader title="ფასები" description="მოქმედი ფასების მართვა, Excel-იმპორტი და ვერსიების ისტორია."/>
    <AdminStats items={[
      {label:"ფასიანი პროდუქტები",value:valid?priced:"—"},
      {label:"ფასდაკლებით",value:valid?discounted:"—"},
      {label:"ფასის გარეშე",value:valid?table.value.rows.length-priced:"—"},
    ]}/>
    <nav className="ad-actions" aria-label="ფასების სექციები">
      <Link className={`ad-button ad-button-${view==="prices"?"primary":"secondary"}`} aria-current={view==="prices"?"page":undefined} href={"/admin/pricing"+priceFilterParams(current)}>პროდუქტების ფასები</Link>
      <Link className={`ad-button ad-button-${view==="import"?"primary":"secondary"}`} aria-current={view==="import"?"page":undefined} href={"/admin/pricing"+(priceFilterParams(current)?priceFilterParams(current)+"&view=import":"?view=import")}>იმპორტი და ისტორია</Link>
    </nav>
    {!ADMIN_DB_READY?<AdminAlert tone="danger">მონაცემთა ბაზა არ არის კონფიგურირებული.</AdminAlert>:view==="import"?
      <div className="grid gap-4">
        <p className="ad-hint">სხვა სექციაზე გადასვლამდე დაასრულეთ ან გააუქმეთ იმპორტი. გამოუქვეყნებელი პრევიუ არ ინახება.</p>
        {can(who.role,"pricing.publish")&&<TemplateDownload kind="pricing" modern/>}
        <DatasetManager dataset="pricing" modern canPublish={can(who.role,"pricing.publish")}/>
      </div>:
      table.error?<ReadFailure what="ფასების სია" error={table.error}/>:
      <AdminCard><PriceTable rows={pricePageOf(all,current)} total={all.length} filter={current} priceError={table.value.priceError} canEdit={can(who.role,"pricing.publish")}/></AdminCard>}
  </div>;
}
