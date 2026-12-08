import Link from "next/link";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { listRefunds } from "@/lib/finance-admin";
import {
  Empty, Figures, FilterLinks, NotConfigured, OrderLink, ReadError, ScreenHead, Window, NoPermission,
} from "@/components/admin/screen";
import {
  METHOD_LABEL, REFUND_STATUS_LABEL, label, money, sumShown, windowNote,
} from "@/lib/finance-view";

export const dynamic = "force-dynamic";

const FILTERS: [string, string][] = [
  ["", "ყველა"],
  ["COMPLETED", "დაბრუნებული"],
  ["PENDING", "მოლოდინში"],
  ["FAILED", "ჩავარდნილი"],
];

/**
 * Money returned to customers (§31.11, §42, §44).
 *
 * What this screen cannot show is what is still OWED: that is per order and
 * derived from the payment, the reductions and the returns together
 * (`v_order_settlement`), so the order card is where it lives. A figure here
 * called "outstanding" would be a different number from the authoritative
 * one, which is how a shop refunds twice.
 */
export default async function AdminRefunds({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "finance.view")) return <NoPermission />;

  if (!ADMIN_DB_READY) return <NotConfigured />;

  const { status = "" } = await searchParams;
  const { rows, total, error } = await listRefunds(status || null);
  const done = rows.filter((r) => r.status === "COMPLETED");

  return (
    <div className="space-y-6">
      <ScreenHead
        title="თანხის დაბრუნება"
        lead="რა დაუბრუნდა კლიენტებს, რომელი შეკვეთიდან, რა მეთოდით და რა მიზეზით."
              exportTable="refunds"
      />

      <FilterLinks base="/admin/refunds" param="status" active={status} options={FILTERS} />

      <Figures
        cells={[
          ["სულ ჩანაწერი", total ?? rows.length],
          ["ნაჩვენები", rows.length],
          ["დასრულებული (ნაჩვენებიდან)", done.length],
          ["ნაჩვენების ჯამი", money(sumShown(done, (r) => r.amount))],
        ]}
      />
      <Window note={windowNote(rows.length, total)} />
      <ReadError error={error} />

      <p className="border border-line bg-surface p-3 text-[12px] font-light leading-5">
        დარჩენილი ვალდებულება თითო შეკვეთაზე იანგარიშება — გადახდილი, შემცირება და
        დაბრუნებული ნაქონი ერთად (§42) — და ჩანს{" "}
        <Link href="/admin/orders" className="underline">შეკვეთის ბარათზე</Link>.
        აქ ასეთი ჯამი განზრახ არ არის: ორი სხვადასხვა რიცხვი ერთი კითხვაზე ზუსტად ის არის,
        რაც ორმაგ დაბრუნებას იწვევს.
      </p>

      {rows.length === 0 ? (
        <Empty text="დაბრუნებული თანხის ჩანაწერი ჯერ არ არის." />
      ) : (
        <div className="border border-line">
          <ul className="divide-y divide-line text-[12px]">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
                <OrderLink number={r.orders?.order_number} />
                <span className="text-black/55">
                  {new Date(r.created_at).toLocaleString("ka-GE")}
                </span>
                <span>{r.orders?.contact_name ?? "—"}</span>
                <span className="text-black/70">{label(METHOD_LABEL, r.method)}</span>
                <span className={r.status === "FAILED" ? "text-sale" : "text-[#1b7a3d]"}>
                  {label(REFUND_STATUS_LABEL, r.status)}
                </span>
                <span className="ml-auto font-semibold">{money(r.amount)}</span>
                <span className="w-full text-[11px] font-light text-black/55">
                  მიზეზი: {r.reason}
                  {r.processed_by && ` · ${r.processed_by}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
