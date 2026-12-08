import { ADMIN_DB_READY } from "@/lib/admin-db";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { listPayments } from "@/lib/finance-admin";
import {
  Empty, Figures, FilterLinks, NotConfigured, OrderLink, ReadError, ScreenHead, Window, NoPermission,
} from "@/components/admin/screen";
import {
  METHOD_LABEL, PAYMENT_STATUS_LABEL, label, money, sumShown, windowNote,
} from "@/lib/finance-view";

export const dynamic = "force-dynamic";

const FILTERS: [string, string][] = [
  ["", "ყველა"],
  ["PAID", "გადახდილი"],
  ["PENDING", "მოლოდინში"],
  ["FAILED", "ჩავარდნილი"],
  ["VOID", "გაუქმებული"],
];

/**
 * Payments across all orders (§31.9, §40, §43).
 *
 * Cash is a payment row like any other — without one there is nothing a
 * refund can be measured against — so this screen is where a cash-on-delivery
 * shop actually sees its takings.
 */
export default async function AdminPayments({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "finance.view")) return <NoPermission />;

  if (!ADMIN_DB_READY) return <NotConfigured />;

  const { status = "" } = await searchParams;
  const { rows, total, error } = await listPayments(status || null);
  const paid = rows.filter((r) => r.status === "PAID");

  return (
    <div className="space-y-6">
      <ScreenHead
        title="გადახდები"
        lead="ყველა შეკვეთის გადახდა ერთად. ნაღდი ფული ისეთივე ჩანაწერია, როგორც ბარათი —
              სწორედ ამიტომ არის რაღაც, რასთანაც თანხის დაბრუნება შეიძლება შედარდეს."
              exportTable="payments"
      />

      <FilterLinks base="/admin/payments" param="status" active={status} options={FILTERS} />

      <Figures
        cells={[
          ["სულ ჩანაწერი", total ?? rows.length],
          ["ნაჩვენები", rows.length],
          ["გადახდილი (ნაჩვენებიდან)", paid.length],
          ["ნაჩვენების ჯამი", money(sumShown(paid, (r) => r.amount))],
        ]}
      />
      <Window note={windowNote(rows.length, total)} />
      <ReadError error={error} />

      {rows.length === 0 ? (
        <Empty text="გადახდის ჩანაწერი ჯერ არ არის." />
      ) : (
        <div className="border border-line">
          <ul className="divide-y divide-line text-[12px]">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
                <OrderLink number={r.orders?.order_number} />
                <span className="text-black/55">
                  {new Date(r.paid_at ?? r.created_at).toLocaleString("ka-GE")}
                </span>
                <span>{r.orders?.contact_name ?? "—"}</span>
                <span className="text-black/70">{label(METHOD_LABEL, r.provider)}</span>
                <span
                  className={
                    r.status === "PAID" ? "text-[#1b7a3d]"
                      : r.status === "FAILED" ? "text-sale" : "text-[#9a6b00]"
                  }
                >
                  {label(PAYMENT_STATUS_LABEL, r.status)}
                </span>
                {r.provider_reference && (
                  <span className="font-light text-black/55">{r.provider_reference}</span>
                )}
                <span className="ml-auto font-semibold">{money(r.amount)}</span>
                {r.recorded_by && (
                  <span className="w-full text-[11px] font-light text-black/55">
                    დააფიქსირა: {r.recorded_by}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
