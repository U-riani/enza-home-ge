import { formatDateTime, formatPriceFlat } from "@/lib/format";
import { serverT } from "@/lib/locale-server";
import { customerStatus, isClosed } from "@/lib/order-status-customer";
import type { CustomerOrder } from "@/lib/orders-customer";
import { variantLabel } from "@/lib/variants";

/**
 * What the customer ordered, and where it has got to (§27, §35, §36).
 *
 * Every figure here is the one stored on the order, not today's price list:
 * a price that moved after the order must not change what the customer is
 * shown they agreed to.
 *
 * A line the sales team removed or that came back is labelled rather than
 * hidden (§25) — an order whose contents silently differ from what was placed
 * is how a customer stops trusting the number at the bottom.
 */
export async function OrderHistory({ orders }: { orders: CustomerOrder[] | null }) {
  const t = await serverT();
  if (orders === null) {
    return (
      <section className="mt-10">
        <h2 className="mb-3 text-[15px] font-semibold">{t("ჩემი შეკვეთები")}</h2>
        <p className="border border-line bg-surface p-4 text-[13px] font-light leading-6">
          {t("შეკვეთების სია ვერ ჩაიტვირთა — ეს არ ნიშნავს, რომ შეკვეთა არ არსებობს.")}
          {t("სცადეთ გვერდის განახლება ან დაგვიკავშირდით.")}
        </p>
      </section>
    );
  }

  if (orders.length === 0) {
    return (
      <section className="mt-10">
        <h2 className="mb-3 text-[15px] font-semibold">{t("ჩემი შეკვეთები")}</h2>
        <div className="border border-line py-10 text-center">
          <p className="text-[13px] font-light text-black/55">
            {t("ჯერ არცერთი შეკვეთა არ გაგიფორმებიათ.")}
          </p>
          {/* An order placed without signing in carries no customer id, so the
              database's own policy cannot match it to this account. Saying so
              is better than letting someone conclude their order was lost. */}
          <p className="mx-auto mt-2 max-w-[420px] text-[11px] font-light leading-5 text-black/55">
            {t("ანგარიშში შესვლის გარეშე გაფორმებული შეკვეთები აქ არ ჩანს —")}
            {t("მათზე დაგვიკავშირდით შეკვეთის ნომრით.")}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="mt-10">
      <h2 className="mb-3 text-[15px] font-semibold">{t("ჩემი შეკვეთები")}</h2>
      <ul className="space-y-4">
        {orders.map((o) => (
          <li key={t(o.id)} className="border border-line">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3">
              <div>
                <p className="text-[14px] font-semibold">{o.order_number}</p>
                <p className="text-[11px] font-light text-black/55">
                  {formatDateTime(o.created_at)}
                </p>
              </div>
              <span
                className={`px-2 py-[3px] text-[11px] font-medium ${
                  isClosed(o.status) ? "bg-surface text-black/60" : "bg-black text-white"
                }`}
              >
                {customerStatus(o.status)}
              </span>
            </div>

            <ul className="divide-y divide-line px-4">
              {o.order_items.map((i) => (
                <li key={t(i.id)} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-light">
                      {i.product_name_at_purchase}
                      {i.status === "REMOVED" && (
                        <span className="ml-2 text-[11px] text-black/55">{t("— ამოღებულია")}</span>
                      )}
                      {i.status === "RETURNED" && (
                        <span className="ml-2 text-[11px] text-black/55">{t("— დაბრუნებულია")}</span>
                      )}
                    </p>
                    <p className="text-[11px] font-light text-black/55">
                      {i.sku_at_purchase}
                      {/* the size and the colour that were bought (0041) */}
                      {variantLabel(i) ? ` · ${variantLabel(i)}` : ""}
                      {" · "}{i.quantity} {t("ცალი")} ×{" "}
                      {i.agreed_unit_price != null ? (
                        <>
                          <span className="line-through">
                            {formatPriceFlat(i.unit_price_at_purchase)}
                          </span>{" "}
                          <strong className="font-medium text-black">
                            {formatPriceFlat(i.agreed_unit_price)}
                          </strong>
                        </>
                      ) : (
                        formatPriceFlat(i.unit_price_at_purchase)
                      )}
                    </p>
                  </div>
                  <span
                    className={`text-[13px] ${
                      i.status === "ACTIVE" ? "font-medium" : "font-light text-black/55 line-through"
                    }`}
                  >
                    {formatPriceFlat(i.line_total)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="space-y-1 border-t border-line px-4 py-3 text-[12px] font-light">
              {o.delivery_cost > 0 && (
                <p className="flex justify-between">
                  <span className="text-black/60">{t("მიწოდება")}</span>
                  <span>{formatPriceFlat(o.delivery_cost)}</span>
                </p>
              )}
              {o.discount > 0 && (
                <p className="flex justify-between">
                  <span className="text-black/60">{t("ფასდაკლება")}</span>
                  <span>−{formatPriceFlat(o.discount)}</span>
                </p>
              )}
              <p className="flex justify-between text-[14px] font-semibold">
                <span>{t("ჯამი")}</span>
                <span>{formatPriceFlat(o.total)}</span>
              </p>
              {(o.delivery_city || o.delivery_address) && (
                <p className="pt-1 text-[11px] text-black/55">
                  {t("მისამართი:")} {[o.delivery_city, o.delivery_address].filter(Boolean).join(", ")}
                </p>
              )}
              {o.cancelled_reason && (
                <p className="pt-1 text-[11px] text-sale">
                  {t("გაუქმების მიზეზი:")} {o.cancelled_reason}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
