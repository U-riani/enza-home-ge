import { ADMIN_DB_READY } from "@/lib/admin-db";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { listReturns } from "@/lib/finance-admin";
import {
  Empty, Figures, FilterLinks, NotConfigured, OrderLink, ReadError, ScreenHead, Window, NoPermission,
} from "@/components/admin/screen";
import { RETURN_STATUS_LABEL, label, money, sumShown, windowNote } from "@/lib/finance-view";

export const dynamic = "force-dynamic";

const FILTERS: [string, string][] = [
  ["", "ყველა"],
  ["ACCEPTED", "მიღებული"],
  ["COMPLETED", "დასრულებული"],
  ["REJECTED", "უარყოფილი"],
];

/**
 * Returned goods across all orders (§31.10, §41).
 *
 * Per item and per quantity, because the specification's own example is a
 * customer keeping a sofa and a table and sending back one lamp. The value
 * shown is what that customer paid for those units (§36), never a later
 * catalogue price.
 */
export default async function AdminReturns({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "finance.view")) return <NoPermission />;

  if (!ADMIN_DB_READY) return <NotConfigured />;

  const { status = "" } = await searchParams;
  const { rows, total, error } = await listReturns(status || null);

  const valueOf = (r: (typeof rows)[number]) =>
    sumShown(r.return_items ?? [], (i) => i.line_total);
  const counted = rows.filter((r) => r.status !== "REJECTED");

  return (
    <div className="space-y-6">
      <ScreenHead
        title="დაბრუნებები"
        lead="რა დაბრუნდა, რომელი შეკვეთიდან და რა ღირდა — იმ ფასად, რომელიც კლიენტმა
              გადაიხადა. უარყოფილი დაბრუნება ჯამებში არ ითვლება."
              exportTable="returns"
      />

      <FilterLinks base="/admin/returns" param="status" active={status} options={FILTERS} />

      <Figures
        cells={[
          ["სულ ჩანაწერი", total ?? rows.length],
          ["ნაჩვენები", rows.length],
          ["მიღებული (ნაჩვენებიდან)", counted.length],
          ["ნაჩვენების ღირებულება", money(sumShown(counted, valueOf))],
        ]}
      />
      <Window note={windowNote(rows.length, total)} />
      <ReadError error={error} />

      {rows.length === 0 ? (
        <Empty text="დაბრუნების ჩანაწერი ჯერ არ არის." />
      ) : (
        <div className="border border-line">
          <ul className="divide-y divide-line text-[12px]">
            {rows.map((r) => (
              <li key={r.id} className="px-4 py-3">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <OrderLink number={r.orders?.order_number} />
                  <span className="text-black/55">
                    {new Date(r.created_at).toLocaleString("ka-GE")}
                  </span>
                  <span>{r.orders?.contact_name ?? "—"}</span>
                  <span className={r.status === "REJECTED" ? "text-sale" : "text-[#1b7a3d]"}>
                    {label(RETURN_STATUS_LABEL, r.status)}
                  </span>
                  <span className="ml-auto font-semibold">
                    {r.status === "REJECTED" ? "—" : money(valueOf(r))}
                  </span>
                </div>
                <ul className="mt-1 space-y-0.5 text-[11px] font-light text-black/65">
                  {(r.return_items ?? []).map((i, n) => (
                    <li key={n}>
                      {i.quantity} × {i.order_items?.product_name_at_purchase ?? "—"}
                      {i.order_items?.sku_at_purchase && ` · SKU ${i.order_items.sku_at_purchase}`}
                      {" · "}{money(i.line_total)}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-[11px] font-light text-black/55">
                  მიზეზი: {r.reason}
                  {r.processed_by && ` · ${r.processed_by}`}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
