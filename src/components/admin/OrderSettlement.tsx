"use client";

import { useState } from "react";
import { formatDateTime, formatMoney } from "@/lib/format";
import { useRouter } from "next/navigation";

export type SettlementView = {
  final_order_total: string;
  originally_paid: string;
  returned_value: string;
  refund_required: string;
  refunded_amount: string;
  outstanding_refund: string;
};

export type ReturnableLineView = {
  order_item_id: string;
  product_name_at_purchase: string;
  ordered_quantity: number;
  returned_quantity: number;
  returnable_quantity: number;
  unit_price_at_purchase: string;
};

export type MoneyRow = {
  id: string;
  amount: string;
  label: string;
  note: string | null;
  at: string | null;
};

const money = (v: string | number) =>
  formatMoney(v);

/**
 * Payments, returns and refunds for one order (§40–§44).
 *
 * The five figures §42 asks for are shown together, because the question an
 * admin actually has is "what do we still owe this customer" and that is only
 * answerable from all five at once.
 *
 * Returns are per line and per quantity (§41): the specification's own example
 * is a customer keeping a sofa and a table and sending back one lamp.
 */
export function OrderSettlement({
  orderId,
  settlement,
  lines,
  payments,
  refunds,
}: {
  orderId: string;
  settlement: SettlementView | null;
  lines: ReturnableLineView[];
  payments: MoneyRow[];
  refunds: MoneyRow[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<"none" | "payment" | "return" | "refund">("none");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("CASH");
  const [reference, setReference] = useState("");

  const outstanding = Number(settlement?.outstanding_refund ?? 0);
  const paid = Number(settlement?.originally_paid ?? 0);
  const total = Number(settlement?.final_order_total ?? 0);

  const send = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/settlement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შესრულდა."); return; }
      setOpen("none");
      setReason("");
      setAmount("");
      setQuantities({});
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const chosen = lines
    .map((l) => ({ order_item_id: l.order_item_id, quantity: quantities[l.order_item_id] ?? 0 }))
    .filter((i) => i.quantity > 0);

  return (
    <div className="space-y-3 border-t border-line pt-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.04em]">
        გადახდა და დაბრუნება
      </p>

      <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-5">
        <Figure label="გადახდილი" value={settlement?.originally_paid} />
        <Figure label="საბოლოო ჯამი" value={settlement?.final_order_total} />
        <Figure label="დასაბრუნებელი" value={settlement?.refund_required} />
        <Figure label="დაბრუნდა" value={settlement?.refunded_amount} />
        <Figure label="დარჩენილი ვალი" value={settlement?.outstanding_refund} strong={outstanding > 0} />
      </div>

      <div className="flex flex-wrap gap-2">
        {paid < total && (
          <button
            onClick={() => { setOpen(open === "payment" ? "none" : "payment"); setAmount(String(total - paid)); }}
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
          >
            გადახდის დაფიქსირება
          </button>
        )}
        {lines.some((l) => l.returnable_quantity > 0) && (
          <button
            onClick={() => setOpen(open === "return" ? "none" : "return")}
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
          >
            დაბრუნების დაფიქსირება
          </button>
        )}
        {outstanding > 0 && (
          <button
            onClick={() => { setOpen(open === "refund" ? "none" : "refund"); setAmount(String(outstanding)); }}
            className="eh-btn eh-btn--filled !h-8 !px-3 !text-[11px]"
          >
            თანხის დაბრუნება
          </button>
        )}
      </div>

      {open === "payment" && (
        <div className="flex flex-wrap items-end gap-3 border border-line p-3">
          <Field label="თანხა">
            <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                   className="h-8 w-28 border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
          </Field>
          <Field label="მეთოდი">
            <select value={method} onChange={(e) => setMethod(e.target.value)}
                    className="h-8 border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black">
              <option value="CASH">ნაღდი</option>
              <option value="TBC">TBC</option>
              <option value="BOG">BOG</option>
            </select>
          </Field>
          <Field label="ქვითარი / ტრანზაქცია">
            <input value={reference} onChange={(e) => setReference(e.target.value)}
                   className="h-8 w-44 border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
          </Field>
          <button
            onClick={() => void send({ action: "payment", amount: Number(amount), method, reference })}
            disabled={busy || !Number(amount)}
            className="eh-btn eh-btn--filled !h-8 !px-3 !text-[11px]"
          >
            შენახვა
          </button>
        </div>
      )}

      {open === "return" && (
        <div className="space-y-2 border border-line p-3">
          <ul className="space-y-2">
            {lines.filter((l) => l.returnable_quantity > 0).map((l) => (
              <li key={l.order_item_id} className="flex flex-wrap items-center gap-3 text-[12px]">
                <span className="min-w-[200px] flex-1">
                  {l.product_name_at_purchase}
                  <span className="block text-[11px] font-light text-black/55">
                    {money(l.unit_price_at_purchase)} · დასაბრუნებელია {l.returnable_quantity}
                    {l.returned_quantity > 0 && ` · უკვე დაბრუნდა ${l.returned_quantity}`}
                  </span>
                </span>
                <input
                  type="number"
                  min={0}
                  max={l.returnable_quantity}
                  value={quantities[l.order_item_id] ?? 0}
                  onChange={(e) =>
                    setQuantities((q) => ({
                      ...q,
                      [l.order_item_id]: Math.max(0, Math.min(l.returnable_quantity, Number(e.target.value) || 0)),
                    }))
                  }
                  className="h-8 w-16 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="მიზეზი*">
              <input value={reason} onChange={(e) => setReason(e.target.value)}
                     className="h-8 w-64 border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
            </Field>
            <button
              onClick={() => void send({ action: "return", items: chosen, reason })}
              disabled={busy || chosen.length === 0 || reason.trim().length < 3}
              className="eh-btn eh-btn--filled !h-8 !px-3 !text-[11px]"
            >
              დაბრუნების დაფიქსირება
            </button>
          </div>
        </div>
      )}

      {open === "refund" && (
        <div className="flex flex-wrap items-end gap-3 border border-line p-3">
          <Field label="თანხა">
            <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                   className="h-8 w-28 border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
          </Field>
          <Field label="მეთოდი">
            <select value={method} onChange={(e) => setMethod(e.target.value)}
                    className="h-8 border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black">
              <option value="CASH">ნაღდი</option>
              <option value="TBC">TBC</option>
              <option value="BOG">BOG</option>
            </select>
          </Field>
          <Field label="მიზეზი*">
            <input value={reason} onChange={(e) => setReason(e.target.value)}
                   className="h-8 w-56 border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
          </Field>
          <button
            onClick={() => void send({ action: "refund", amount: Number(amount), method, reason })}
            disabled={busy || !Number(amount) || reason.trim().length < 3}
            className="eh-btn eh-btn--filled !h-8 !px-3 !text-[11px]"
          >
            დაბრუნების შენახვა
          </button>
          <p className="w-full text-[11px] font-light text-black/55">
            მაქსიმუმ {money(outstanding)} — ვალდებულებაზე მეტს ბაზა არ მიიღებს.
          </p>
        </div>
      )}

      {error && <p className="text-[12px] text-sale">{error}</p>}

      {(payments.length > 0 || refunds.length > 0) && (
        <ul className="space-y-1 text-[11px] font-light text-black/65">
          {payments.map((p) => (
            <li key={p.id}>
              {p.at && formatDateTime(p.at)} · გადახდა{" "}
              <span className="font-medium text-black">{money(p.amount)}</span> · {p.label}
              {p.note && ` · ${p.note}`}
            </li>
          ))}
          {refunds.map((r) => (
            <li key={r.id}>
              {r.at && formatDateTime(r.at)} · დაბრუნება{" "}
              <span className="font-medium text-sale">−{money(r.amount)}</span> · {r.label}
              {r.note && ` · ${r.note}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Figure({ label, value, strong }: { label: string; value?: string; strong?: boolean }) {
  return (
    <div className="bg-white px-3 py-2">
      <p className="text-[10px] font-light uppercase tracking-[0.04em] text-black/55">{label}</p>
      <p className={`text-[13px] ${strong ? "font-semibold text-sale" : "font-medium"}`}>
        {money(value ?? 0)}
      </p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium">{label}</span>
      {children}
    </label>
  );
}
