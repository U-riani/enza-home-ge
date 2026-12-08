import { ExportButton } from "@/components/admin/ExportButton";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { consultants, identity } from "@/lib/staff-admin";
import { countOrders, listOrders } from "@/lib/orders-admin";
import { historiesFor } from "@/lib/orders-admin";
import {
  paymentsFor, refundsFor, returnableLinesFor, settlements, type Settlement,
} from "@/lib/settlement-admin";
import { ORDERS_PER_PAGE, filterToParams, orderFilterFromParams } from "@/lib/orders-query";
import { OrderCard } from "@/components/admin/OrderCard";
import { OrdersToolbar } from "@/components/admin/OrdersToolbar";

export const dynamic = "force-dynamic";

/** Sales team order review (§22, §25, §27, §28). */
export default async function AdminOrders({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "orders.view")) return <NoPermission />;

  if (!ADMIN_DB_READY) {
    return (
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">წაკითხვა არ არის კონფიგურირებული.</p>
        <p className="mt-2 text-black/70">
          დაამატეთ <code className="bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> Vercel-ში.
        </p>
      </div>
    );
  }

  // the filter is read from the URL, so a search can be reloaded and shared
  const filter = orderFilterFromParams(
    new URLSearchParams(
      Object.entries(await searchParams).flatMap(([k, v]) =>
        typeof v === "string" ? [[k, v] as [string, string]] : [],
      ),
    ),
  );
  /**
   * 🔴 A failed read must not look like an empty shop.
   *
   * This used to be `.catch(() => [])`, so a database that answered 401 —
   * a rotated or revoked service key, say — printed „შეკვეთა ჯერ არ
   * მიგვიღია" on a shop that had orders. Found when the requests screen next
   * door claimed to be unconfigured in a process where it was configured.
   */
  let failure: string | null = null;
  const [orders, total] = await Promise.all([
    listOrders(filter).catch((e: unknown) => {
      failure = e instanceof Error ? e.message : String(e);
      return [];
    }),
    // honest-read-ok: a missing TOTAL is shown as „ნაჩვენებია N" with no
    // total; the list's own failure is reported above
    countOrders(filter).catch(() => null),
  ]);

  /**
   * Each order's trail (§38), settlement (§42), payments, refunds and
   * returnable lines — in FIVE queries, not five per order.
   *
   * They are all rendered, so none can simply be dropped: a card drawn
   * without its settlement shows dashes where real figures belong, and §25's
   * editing has to know what has already been returned before it offers a
   * smaller quantity. What changed is that a screen of orders no longer
   * costs ~120 round trips to a database in another region.
   */
  const ids = orders.map((o) => o.id);
  const [histories, settlementRows, lines, paid, given, staff] = await Promise.all([
    historiesFor(ids).catch(() => ({}) as Awaited<ReturnType<typeof historiesFor>>),
    settlements(ids).catch(() => [] as Settlement[]),
    returnableLinesFor(ids).catch(() => ({}) as Awaited<ReturnType<typeof returnableLinesFor>>),
    paymentsFor(ids).catch(() => ({}) as Awaited<ReturnType<typeof paymentsFor>>),
    refundsFor(ids).catch(() => ({}) as Awaited<ReturnType<typeof refundsFor>>),
    // the consultant picker's options (owner's request, 2026-11-13); empty
    // while no staff account exists, which is when it is not required either
    consultants(),
  ]);
  const settlementFor = Object.fromEntries(settlementRows.map((s) => [s.order_id, s]));
  const fresh = orders.filter((o) => o.status === "NEW").length;
  const pages = total === null ? 1 : Math.max(1, Math.ceil(total / ORDERS_PER_PAGE));

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-[20px] font-semibold">შეკვეთები</h1>
          <ExportButton table="orders" />
        </div>
        <p className="mt-1 text-[13px] font-light text-black/60">
          საიტიდან მიღებული შეკვეთები. APEX-ში არაფერი იქმნება ავტომატურად —
          ERP-ის შეკვეთას სალესი ხელით ქმნის და ნომერს აქ წერს.
        </p>
      </div>

      {failure && (
        <div className="border border-sale bg-[#fdf1f1] p-4 text-[13px] font-light leading-6">
          <p className="font-medium text-sale">შეკვეთები ვერ წაიკითხა.</p>
          <p className="mt-1 text-black/70">
            ქვემოთ ცარიელი სია იმას არ ნიშნავს, რომ შეკვეთა არ არის — ბაზამ პასუხი ვერ გასცა:{" "}
            <code className="bg-white px-1">{failure}</code>
          </p>
        </div>
      )}

      <OrdersToolbar total={total} shown={orders.length} />

      {orders.length === 0 ? (
        <div className="border border-line py-16 text-center text-[13px] font-light text-black/55">
          {filter.q || filter.status !== "ALL"
            ? "ამ პირობებით შეკვეთა ვერ მოიძებნა."
            : "შეკვეთა ჯერ არ მიგვიღია."}
        </div>
      ) : (
        <>
          {fresh > 0 && (
            <p className="text-[12px] font-light text-black/60">
              ამ გვერდზე ახალი: <strong className="font-medium text-sale">{fresh}</strong>
            </p>
          )}
          <ul className="space-y-3">
            {orders.map((o) => (
              <OrderCard
                key={o.id}
                order={o}
                consultants={staff.map((c) => ({ email: c.email, name: c.name }))}
                me={who.staff?.email ?? null}
                history={histories[o.id] ?? []}
                settlement={settlementFor[o.id] ?? null}
                returnableLines={lines[o.id] ?? []}
                payments={(paid[o.id] ?? []).map((p) => ({
                  id: p.id, amount: p.amount, label: p.provider,
                  note: p.provider_reference, at: p.paid_at,
                }))}
                refunds={(given[o.id] ?? []).map((r) => ({
                  id: r.id, amount: r.amount, label: r.method,
                  note: r.reason, at: r.created_at,
                }))}
              />
            ))}
          </ul>

          {pages > 1 && (
            <nav className="flex flex-wrap items-center gap-2 pt-2 text-[12px]">
              {filter.page > 1 && (
                <a
                  href={`/admin/orders${filterToParams({ ...filter, page: filter.page - 1 })}`}
                  className="border border-line-strong px-3 py-1 font-light"
                >
                  ← წინა
                </a>
              )}
              <span className="font-light text-black/60">
                გვერდი {filter.page} / {pages}
              </span>
              {filter.page < pages && (
                <a
                  href={`/admin/orders${filterToParams({ ...filter, page: filter.page + 1 })}`}
                  className="border border-line-strong px-3 py-1 font-light"
                >
                  შემდეგი →
                </a>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
