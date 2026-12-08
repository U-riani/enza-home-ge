import { ADMIN_DB_READY } from "@/lib/admin-db";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { listOrderItems } from "@/lib/finance-admin";
import {
  Empty, Figures, FilterLinks, NotConfigured, OrderLink, ReadError, ScreenHead, Window, NoPermission,
} from "@/components/admin/screen";
import {
  ITEM_STATUS_LABEL, label, money, sumShown, windowNote,
} from "@/lib/finance-view";
import { ORDER_STATUS_LABEL, type OrderStatus } from "@/lib/order-types";

export const dynamic = "force-dynamic";

const FILTERS: [string, string][] = [
  ["", "ყველა"],
  ["ACTIVE", "აქტიური"],
  ["REMOVED", "ამოღებული"],
  ["RETURNED", "დაბრუნებული"],
];

/**
 * Order lines across all orders (§31.3, §36).
 *
 * The question the orders screen cannot answer: who ordered this product. A
 * SKU there is buried inside an order whose number nobody knows yet, so a
 * sales call that starts "someone ordered the grey MAYFAIR last week" has
 * nowhere to go. Here it is one search.
 *
 * Every figure is the one captured at purchase (§36) — the price of an old
 * line does not follow the catalogue.
 */
export default async function AdminOrderItems({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "orders.view")) return <NoPermission />;

  if (!ADMIN_DB_READY) return <NotConfigured />;

  const { q = "", status = "" } = await searchParams;
  const { rows, total, error } = await listOrderItems(q || null, status || null);
  const units = rows.reduce((n, r) => n + r.quantity, 0);

  return (
    <div className="space-y-6">
      <ScreenHead
        title="შეკვეთის პოზიციები"
        lead="ყველა შეკვეთის ყველა ხაზი, SKU-ით მოსაძებნი. ფასი და დასახელება ისეთია,
              როგორიც შეძენის მომენტში იყო — ძველი შეკვეთა კატალოგის ცვლილებას არ მიჰყვება."
              exportTable="order-items"
      />

      <form className="flex flex-wrap gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="SKU, დასახელება ან APEX კოდი"
          className="h-9 w-full max-w-[320px] border border-line-strong px-3 text-[12px] outline-none focus:border-black"
        />
        {status && <input type="hidden" name="status" value={status} />}
        <button type="submit" className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px]">
          ძებნა
        </button>
      </form>

      <FilterLinks base="/admin/order-items" param="status" active={status} options={FILTERS} />

      <Figures
        cells={[
          ["სულ ხაზი", total ?? rows.length],
          ["ნაჩვენები", rows.length],
          ["ერთეული (ნაჩვენებიდან)", units],
          ["ნაჩვენების ჯამი", money(sumShown(rows, (r) => r.line_total))],
        ]}
      />
      <Window note={windowNote(rows.length, total)} />
      <ReadError error={error} />

      {rows.length === 0 ? (
        <Empty text={q ? "ამ ძებნაზე ხაზი ვერ მოიძებნა." : "შეკვეთის ხაზი ჯერ არ არის."} />
      ) : (
        <div className="border border-line">
          <ul className="divide-y divide-line text-[12px]">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
                <OrderLink number={r.orders?.order_number} />
                <span className="text-black/55">
                  {new Date(r.orders?.created_at ?? r.created_at).toLocaleDateString("ka-GE")}
                </span>
                <span className={r.status === "ACTIVE" ? "" : "text-black/55 line-through"}>
                  {r.product_name_at_purchase}
                  {r.colour && <span className="text-black/55"> · {r.colour}</span>}
                </span>
                <span className="font-light text-black/55">
                  SKU {r.sku_at_purchase}
                  {r.apex_product_code && ` · APEX ${r.apex_product_code}`}
                </span>
                {r.status !== "ACTIVE" && (
                  <span className="text-[11px] text-[#9a6b00]">
                    {label(ITEM_STATUS_LABEL, r.status)}
                  </span>
                )}
                {r.orders?.status && (
                  <span className="text-[11px] text-black/55">
                    {ORDER_STATUS_LABEL[r.orders.status as OrderStatus] ?? r.orders.status}
                  </span>
                )}
                <span className="ml-auto whitespace-nowrap">
                  {r.quantity} ×{" "}
                  {r.agreed_unit_price != null ? (
                    <>
                      <span className="line-through text-black/55">
                        {money(r.unit_price_at_purchase)}
                      </span>{" "}
                      {money(r.agreed_unit_price)}
                    </>
                  ) : (
                    money(r.unit_price_at_purchase)
                  )}{" "}
                  = <strong className="font-semibold">{money(r.line_total)}</strong>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
