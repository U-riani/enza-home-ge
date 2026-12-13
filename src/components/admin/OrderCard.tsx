"use client";

import { useState } from "react";
import { variantLabel } from "@/lib/variants";
import { formatDateTime, formatMoney } from "@/lib/format";
import { useRouter } from "next/navigation";
import { ORDER_STATUSES, ORDER_STATUS_LABEL, type OrderStatus } from "@/lib/order-types";
import {
  OrderSettlement, type MoneyRow, type ReturnableLineView, type SettlementView,
} from "@/components/admin/OrderSettlement";
import { OrderErpBreakdown } from "@/components/admin/OrderErpBreakdown";
import { OrderEditor } from "@/components/admin/OrderEditor";
import { SAVE_BLOCKED, orderSaveBlock } from "@/lib/order-consultant";

export type OrderView = {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_method: string;
  payment_status: string;
  contact_name: string;
  phone: string;
  email: string | null;
  phone_verified_at: string | null;
  delivery_city: string | null;
  delivery_address: string | null;
  note: string | null;
  subtotal: string;
  delivery_cost: string;
  total: string;
  apex_order_number: string | null;
  consultant_email: string | null;
  consultant_name: string | null;
  created_at: string;
  cancelled_reason: string | null;
  order_items: {
    id: string;
    sku_at_purchase: string;
    product_name_at_purchase: string;
    apex_product_code: string | null;
    colour: string | null;
    quantity: number;
    unit_price_at_purchase: string;
    agreed_unit_price: string | null;
    agreed_price_at: string | null;
    agreed_price_by: string | null;
    agreed_price_reason: string | null;
    line_total: string;
    /** ACTIVE, or REMOVED by an edit (§25) — removed lines stay for the trail */
    status: string;
  }[];
};

const money = (v: string | number) =>
  formatMoney(v);

/**
 * One order, the way §22 asks for it: who, which number, whether that number
 * was ever verified, what they bought, what it cost, and where it stands.
 */
export type HistoryEntry = {
  action: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  changed_by: string | null;
  reason: string | null;
  changed_at: string;
};

/** The active staff an order may be assigned to (owner's request, 2026-11-13). */
export type ConsultantOption = { email: string; name: string };

export function OrderCard({
  order,
  history = [],
  settlement = null,
  returnableLines = [],
  payments = [],
  refunds = [],
  consultants = [],
  me = null,
}: {
  order: OrderView;
  history?: HistoryEntry[];
  settlement?: SettlementView | null;
  returnableLines?: ReturnableLineView[];
  payments?: MoneyRow[];
  refunds?: MoneyRow[];
  /** empty while no staff account exists — then the field has nothing to offer */
  consultants?: ConsultantOption[];
  /** the signed-in person, pre-selected on an order nobody has taken yet */
  me?: string | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [reason, setReason] = useState("");
  const [apex, setApex] = useState(order.apex_order_number ?? "");
  /**
   * Pre-selected, in this order: whoever already owns the order, else the
   * person signed in if they are on the list, else nothing. Pre-selecting
   * the signed-in person is a convenience, not an assumption — the value is
   * only written when they save, and the audit row records both the
   * consultant and the account that named them.
   */
  const mine = me && consultants.some((c) => c.email === me) ? me : "";
  const [consultant, setConsultant] = useState(order.consultant_email ?? mine);

  // one rule, shared with the database (0032) and tested in
  // tests/order-consultant.test.ts — not four clauses inside `disabled`
  const blocked = orderSaveBlock({
    consultants: consultants.length,
    consultant,
    currentConsultant: order.consultant_email,
    status,
    currentStatus: order.status,
    reason,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  // a line removed by an edit (§25) is kept, not deleted: the order it was
  // placed with is part of the record
  const active = order.order_items.filter((i) => i.status === "ACTIVE");
  const removed = order.order_items.filter((i) => i.status !== "ACTIVE");
  const returnedOf = Object.fromEntries(
    returnableLines.map((l) => [l.order_item_id, l.returned_quantity]),
  );

  const send = async (patch: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "ვერ შეინახა.");
        return false;
      }
      router.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`border border-line ${order.status === "NEW" ? "bg-sale/[0.03]" : ""}`}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 text-left"
      >
        <span className="text-[13px] font-semibold">{order.order_number}</span>
        <span className="text-[12px] text-black/55">
          {formatDateTime(order.created_at)}
        </span>
        <span className="text-[12px] font-medium">{order.contact_name}</span>
        <span className="text-[12px] text-black/60">{order.phone}</span>
        {!order.phone_verified_at && (
          <span className="text-[11px] text-[#9a6b00]">ნომერი დაუდასტურებელია</span>
        )}
        {order.consultant_name ? (
          <span className="text-[11px] text-black/60">
            კონსულტანტი: {order.consultant_name}
          </span>
        ) : (
          consultants.length > 0 && (
            <span className="text-[11px] text-[#9a6b00]">კონსულტანტი არ არის მონიშნული</span>
          )
        )}
        <span className="ml-auto text-[13px] font-semibold">{money(order.total)}</span>
        <span className="text-[12px] text-black/70">{ORDER_STATUS_LABEL[order.status]}</span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-line px-4 py-4">
          <ul className="divide-y divide-line text-[12px]">
            {active.map((i) => (
              <li key={i.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {i.product_name_at_purchase}
                  {/* which one of the family — the size the customer picked
                      (0041) beside the colour; see `variantLabel` */}
                  {variantLabel(i) && (
                    <span className="text-black/55"> · {variantLabel(i)}</span>
                  )}
                  <span className="block text-[11px] font-light text-black/55">
                    SKU {i.sku_at_purchase}
                    {i.apex_product_code && ` · APEX ${i.apex_product_code}`}
                  </span>
                </span>
                {/* 🔴 BOTH FIGURES, never just the one that is charged: an
                    agreed price with the original hidden is a discount nobody
                    can audit, and the struck-through number is what makes the
                    concession visible on the screen the sales team reads.
                    `!= null` is also deliberate — before migration 0037 the
                    column does not exist, so PostgREST answers `undefined`, and
                    a strict `!== null` would render „₾NaN" on every line of
                    every order in the window between the deploy and the
                    migration. */}
                <span className="whitespace-nowrap">
                  {i.quantity} ×{" "}
                  {i.agreed_unit_price != null ? (
                    <>
                      <span className="line-through text-black/55">
                        {money(i.unit_price_at_purchase)}
                      </span>{" "}
                      {money(i.agreed_unit_price)}
                    </>
                  ) : (
                    money(i.unit_price_at_purchase)
                  )}{" "}
                  = <strong className="font-semibold">{money(i.line_total)}</strong>
                </span>
              </li>
            ))}
            {removed.map((i) => (
              <li key={i.id} className="flex flex-wrap justify-between gap-2 py-2 text-black/55">
                <span className="line-through">
                  {i.product_name_at_purchase}
                  {variantLabel(i) && <span> · {variantLabel(i)}</span>}
                  <span className="block text-[11px] font-light no-underline">
                    SKU {i.sku_at_purchase} · ამოღებულია
                  </span>
                </span>
                <span className="whitespace-nowrap line-through">
                  {i.quantity} × {money(i.unit_price_at_purchase)}
                </span>
              </li>
            ))}
            <li className="flex justify-between py-2 text-black/65">
              <span>ჯამი</span><span>{money(order.subtotal)}</span>
            </li>
            <li className="flex justify-between py-2 text-black/65">
              <span>მიწოდება</span><span>{money(order.delivery_cost)}</span>
            </li>
          </ul>
          <OrderErpBreakdown orderId={order.id}/>

          <div className="grid gap-3 text-[12px] sm:grid-cols-2">
            <div>
              <p className="font-medium">მიწოდება</p>
              <p className="font-light text-black/70">
                {[order.delivery_city, order.delivery_address].filter(Boolean).join(", ") || "—"}
              </p>
              {order.note && <p className="mt-1 font-light text-black/60">{order.note}</p>}
            </div>
            <div>
              <p className="font-medium">გადახდა</p>
              <p className="font-light text-black/70">
                {order.payment_method === "CASH" ? "ნაღდი მიწოდებისას" : order.payment_method}
                {" · "}
                {order.payment_status === "UNPAID" ? "გადაუხდელი" : order.payment_status}
              </p>
              {order.email && <p className="mt-1 font-light text-black/60">{order.email}</p>}
            </div>
          </div>

          {order.cancelled_reason && (
            <p className="bg-surface p-3 text-[12px] font-light">
              გაუქმების მიზეზი: {order.cancelled_reason}
            </p>
          )}

          <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
            {/* Owner's request, 2026-11-13: the order says which consultant
                is responsible for it, and the status cannot move without one
                once staff accounts exist — the database enforces that (0032),
                this only shows it before the save is refused. */}
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium">
                კონსულტანტი {consultants.length > 0 && <span className="text-sale">*</span>}
              </span>
              <select
                value={consultant}
                onChange={(e) => setConsultant(e.target.value)}
                disabled={consultants.length === 0}
                className="h-9 min-w-[200px] border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black disabled:bg-surface disabled:text-black/55"
              >
                <option value="">
                  {consultants.length === 0 ? "ანგარიშები ჯერ არ არის" : "— აირჩიეთ —"}
                </option>
                {consultants.map((c) => (
                  <option key={c.email} value={c.email}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium">სტატუსი</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as OrderStatus)}
                className="h-9 min-w-[200px] border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black"
              >
                {ORDER_STATUSES.map((s) => (
                  <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium">
                მიზეზი {status === "CANCELLED" && <span className="text-sale">*</span>}
              </span>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="h-9 w-56 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
              />
            </label>
            <button
              onClick={() => void send({ status, reason, consultant })}
              disabled={busy || blocked !== null}
              className="eh-btn eh-btn--filled !h-9 !px-4 !text-[12px]"
            >
              შენახვა
            </button>
            {/* why the button is off, rather than a dead button — except for
                „nothing changed", which is the state every freshly opened card
                is in and would be a permanent complaint under the button */}
            {blocked && blocked !== SAVE_BLOCKED.NOTHING_CHANGED && (
              <p className="pb-2 text-[11px] font-light text-black/55">{blocked}</p>
            )}
            {consultants.length === 0 && (
              <p className="pb-2 text-[11px] font-light text-black/55">
                კონსულტანტების სია თანამშრომლების ანგარიშებიდან ივსება.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium">APEX-ის შეკვეთის ნომერი</span>
              <input
                value={apex}
                onChange={(e) => setApex(e.target.value)}
                placeholder="SO-00018492"
                className="h-9 w-56 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
              />
            </label>
            <button
              onClick={() => void send({ apexNumber: apex })}
              disabled={busy || apex === (order.apex_order_number ?? "")}
              className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px]"
            >
              ნომრის შენახვა
            </button>
            <p className="text-[11px] font-light text-black/55">
              საიტი APEX-ში არაფერს წერს — ნომერი მხოლოდ კავშირისთვისაა.
            </p>
          </div>

          {error && <p className="text-[12px] text-sale">{error}</p>}

          <OrderEditor
            orderId={order.id}
            status={order.status}
            lines={active.map((i) => ({
              id: i.id,
              sku_at_purchase: i.sku_at_purchase,
              product_name_at_purchase: i.product_name_at_purchase,
              colour: i.colour,
              quantity: i.quantity,
              unit_price_at_purchase: i.unit_price_at_purchase,
              agreed_unit_price: i.agreed_unit_price,
              agreed_price_by: i.agreed_price_by,
              agreed_price_reason: i.agreed_price_reason,
              returned_quantity: returnedOf[i.id] ?? 0,
            }))}
            delivery={{
              contact_name: order.contact_name,
              phone: order.phone,
              email: order.email,
              delivery_city: order.delivery_city,
              delivery_address: order.delivery_address,
              note: order.note,
            }}
          />

          <OrderSettlement
            orderId={order.id}
            settlement={settlement}
            lines={returnableLines}
            payments={payments}
            refunds={refunds}
          />

          {history.length > 0 && (
            <div className="border-t border-line pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em]">ისტორია</p>
              <ul className="mt-2 space-y-1 text-[11px] font-light text-black/65">
                {history.map((h, i) => (
                  <li key={i}>
                    {formatDateTime(h.changed_at)} · {h.field ?? h.action}:{" "}
                    {h.old_value ?? "—"} → <span className="font-medium text-black">{h.new_value ?? "—"}</span>
                    {h.changed_by && <> · {h.changed_by}</>}
                    {h.reason && <> · {h.reason}</>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
