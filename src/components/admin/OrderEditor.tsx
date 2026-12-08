"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/format";
import { useRouter } from "next/navigation";
import { canEditOrderItems, type OrderStatus } from "@/lib/order-types";
import {
  QUICK_REASONS, composeReason, parseAgreedPrice, priceChange, priceWarning,
  reasonAcceptable,
} from "@/lib/agreed-price";

export type EditableLine = {
  id: string;
  sku_at_purchase: string;
  product_name_at_purchase: string;
  colour: string | null;
  quantity: number;
  /** the published figure — never overwritten, however often the price is agreed */
  unit_price_at_purchase: string;
  /** the price agreed with this customer, or null when the published one applies */
  agreed_unit_price: string | null;
  agreed_price_by: string | null;
  agreed_price_reason: string | null;
  /** already returned (§41) — a line may not shrink below it, nor be repriced */
  returned_quantity: number;
};

export type DeliveryFields = {
  contact_name: string;
  phone: string;
  email: string | null;
  delivery_city: string | null;
  delivery_address: string | null;
  note: string | null;
};

const money = (v: string | number) =>
  formatMoney(v);

/**
 * The agreed price of a line, or null.
 *
 * 🔴 `?? null`, NOT `!== null`. Until migration 0037 is applied the column does
 * not exist, so PostgREST answers `undefined` — and `undefined !== null` is
 * true, which would have put „₾NaN" on every line of every order in the window
 * between the deploy and the migration. Normalising here makes both orderings
 * of that release safe, and there is one of it so the two panels cannot
 * disagree.
 */
function agreedOf(l: EditableLine): number | null {
  const raw = l.agreed_unit_price ?? null;
  if (raw === null) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/**
 * §25 — editing an order the sales team is still holding.
 *
 * There is no save without a reason: §33 wants every change answerable
 * afterwards, and the database refuses one anyway.
 *
 * 🔴 AND THE ONE PRICE FIELD IS NARROWER THAN IT LOOKS (owner's request,
 * 2026-11-21). An ADDED line is still priced by the database from the
 * published list — a figure typed into this form can never become a catalogue
 * price or reach the storefront. „შეთანხმებული ფასი" settles ONE line of THIS
 * order with a named customer: the published figure stays on the line beside
 * it, the difference is shown before the save, and both the change and any
 * reset are in the order's history with a name, a time and a reason.
 */
export function OrderEditor({
  orderId,
  status,
  lines,
  delivery,
}: {
  orderId: string;
  status: OrderStatus;
  lines: EditableLine[];
  delivery: DeliveryFields;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"none" | "items" | "delivery" | "price">("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [sku, setSku] = useState("");
  const [addQuantity, setAddQuantity] = useState(1);
  const [reason, setReason] = useState("");

  const [fields, setFields] = useState<Record<string, string>>({});
  const [deliveryReason, setDeliveryReason] = useState("");

  /** which line is being repriced; only one at a time, so the figures on
      screen always belong to the line the button will save */
  const [priceLine, setPriceLine] = useState<string | null>(null);
  const [priceInput, setPriceInput] = useState("");
  const [quickReason, setQuickReason] = useState<string>(QUICK_REASONS[0]);
  const [priceComment, setPriceComment] = useState("");
  /** the second step: nothing is sent until the figures have been confirmed */
  const [confirming, setConfirming] = useState<"set" | "reset" | null>(null);

  const editable = canEditOrderItems(status);

  const quantityOf = (l: EditableLine) => quantities[l.id] ?? l.quantity;
  const changed = lines
    .filter((l) => quantityOf(l) !== l.quantity)
    .map((l) => ({ order_item_id: l.id, quantity: quantityOf(l) }));
  const adding = sku.trim().length > 0 && addQuantity > 0;
  const changes = adding
    ? [...changed, { sku: sku.trim(), quantity: addQuantity }]
    : changed;

  const deliveryChanges = Object.fromEntries(
    Object.entries(fields).filter(([key, value]) => {
      const current = (delivery as unknown as Record<string, string | null>)[key] ?? "";
      return value.trim().length > 0 && value.trim() !== current;
    }),
  );

  const send = async (payload: Record<string, unknown>, message: string) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok?: boolean; error?: string; total_before?: string; total_after?: string;
      };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      setDone(
        data.total_before !== undefined && data.total_after !== undefined
          ? `${message} ჯამი: ${money(data.total_before)} → ${money(data.total_after)}`
          : message,
      );
      setQuantities({});
      setSku("");
      setAddQuantity(1);
      setReason("");
      setFields({});
      setDeliveryReason("");
      setPriceLine(null);
      setPriceInput("");
      setPriceComment("");
      setConfirming(null);
      setOpen("none");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-line pt-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.04em]">შეკვეთის რედაქტირება</p>

      {!editable ? (
        <p className="bg-surface p-3 text-[12px] font-light leading-5 text-black/70">
          ამ სტატუსში პოზიციები აღარ იცვლება — შეკვეთა APEX-შია შექმნილი ან დასრულებული.
          ERP-ის შეკვეთა ამ მომენტიდან ჩანაწერია; თანხის დასაბრუნებლად გამოიყენეთ დაბრუნება.
          მიწოდების მონაცემები კი კვლავ შეიძლება დაზუსტდეს.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {editable && (
          <button
            onClick={() => setOpen(open === "items" ? "none" : "items")}
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
          >
            პოზიციების შეცვლა
          </button>
        )}
        {editable && (
          <button
            onClick={() => {
              setOpen(open === "price" ? "none" : "price");
              setConfirming(null);
            }}
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
          >
            შეთანხმებული ფასი
          </button>
        )}
        <button
          onClick={() => setOpen(open === "delivery" ? "none" : "delivery")}
          className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
        >
          მიწოდება და კონტაქტი
        </button>
      </div>

      {open === "items" && editable && (
        <div className="space-y-3 bg-surface p-3">
          <ul className="divide-y divide-line text-[12px]">
            {lines.map((l) => {
              const value = quantityOf(l);
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="min-w-[180px] flex-1">
                    {l.product_name_at_purchase}
                    {l.colour && <span className="text-black/55"> · {l.colour}</span>}
                    {/* the price this line is actually charged at — showing
                        the catalogue figure here while the total used the
                        agreed one is how a screen stops adding up */}
                    <span className="block text-[11px] font-light text-black/55">
                      SKU {l.sku_at_purchase} ·{" "}
                      {agreedOf(l) !== null ? (
                        <>
                          <span className="line-through">{money(l.unit_price_at_purchase)}</span>{" "}
                          {money(agreedOf(l) as number)}
                        </>
                      ) : (
                        money(l.unit_price_at_purchase)
                      )}
                      {l.returned_quantity > 0 && ` · დაბრუნდა ${l.returned_quantity}`}
                    </span>
                  </span>
                  <input
                    type="number"
                    min={l.returned_quantity}
                    max={999}
                    value={value}
                    onChange={(e) =>
                      setQuantities((q) => ({ ...q, [l.id]: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    className="h-8 w-20 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                  />
                  <span className="w-28 text-[11px] font-light text-black/55">
                    {value === 0
                      ? "ამოიშლება"
                      : value !== l.quantity
                        ? `იყო ${l.quantity}`
                        : ""}
                  </span>
                </li>
              );
            })}
            {lines.length === 0 && (
              <li className="py-2 text-[11px] font-light text-black/55">აქტიური პოზიცია არ არის.</li>
            )}
          </ul>

          <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium">პოზიციის დამატება — SKU</span>
              <input
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="1504023"
                className="h-8 w-40 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium">რაოდენობა</span>
              <input
                type="number"
                min={1}
                max={999}
                value={addQuantity}
                onChange={(e) => setAddQuantity(Math.max(1, Number(e.target.value) || 1))}
                className="h-8 w-20 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
              />
            </label>
            <p className="text-[11px] font-light text-black/55">
              ფასს ბაზა აიღებს გამოქვეყნებული ფასთა სიიდან — ხელით ფასი არ იწერება.
            </p>
          </div>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">
              მიზეზი <span className="text-sale">*</span>
            </span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="კლიენტმა ტელეფონით შეამცირა რაოდენობა"
              className="h-8 w-full max-w-md border border-line-strong px-2 text-[12px] outline-none focus:border-black"
            />
          </label>

          <button
            onClick={() => void send({ action: "items", changes, reason }, "პოზიციები შეიცვალა.")}
            disabled={busy || changes.length === 0 || reason.trim().length < 3}
            className="eh-btn eh-btn--filled !h-8 !px-4 !text-[11px]"
          >
            ცვლილების შენახვა
          </button>
        </div>
      )}


      {open === "price" && editable && (
        <div className="space-y-3 bg-surface p-3">
          <p className="text-[11px] font-light leading-5 text-black/70">
            აირჩიეთ პოზიცია და მიუთითეთ კლიენტთან შეთანხმებული ფასი ერთ ერთეულზე.
            საწყისი ფასი რჩება ჩანაწერში — ცვლილება ისტორიაში იწერება სახელით,
            დროით და მიზეზით.
          </p>

          <ul className="divide-y divide-line text-[12px]">
            {lines.map((l) => {
              const original = Number(l.unit_price_at_purchase);
              const agreed = agreedOf(l);
              const current = agreed ?? original;
              const selected = priceLine === l.id;
              const locked = l.returned_quantity > 0;
              const typed = selected ? parseAgreedPrice(priceInput) : null;
              const change = typed === null ? null : priceChange(original, typed, l.quantity);
              const warning = typed === null ? null : priceWarning(original, typed);
              const reason = composeReason(quickReason, priceComment);
              const sameAsNow = typed !== null && typed === current;

              return (
                <li key={l.id} className="space-y-2 py-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="min-w-[180px] flex-1">
                      {l.product_name_at_purchase}
                      {l.colour && <span className="text-black/55"> · {l.colour}</span>}
                      <span className="block text-[11px] font-light text-black/55">
                        SKU {l.sku_at_purchase} · {l.quantity} ცალი ·{" "}
                        {agreed === null ? (
                          <>ფასი {money(original)}</>
                        ) : (
                          <>
                            <span className="line-through">{money(original)}</span>{" "}
                            <strong className="font-semibold text-black">{money(agreed)}</strong>
                          </>
                        )}
                      </span>
                      {agreed !== null && (
                        <span className="block text-[11px] font-light text-black/55">
                          {l.agreed_price_by && `${l.agreed_price_by} · `}
                          {l.agreed_price_reason}
                        </span>
                      )}
                    </span>

                    {locked ? (
                      <span className="text-[11px] font-light text-black/55">
                        დაბრუნებულია — ფასი აღარ იცვლება
                      </span>
                    ) : (
                      <button
                        onClick={() => {
                          setPriceLine(selected ? null : l.id);
                          setPriceInput(selected ? "" : String(current));
                          setPriceComment("");
                          setConfirming(null);
                        }}
                        className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
                      >
                        {selected ? "დახურვა" : agreed === null ? "ფასის მითითება" : "ფასის შეცვლა"}
                      </button>
                    )}
                  </div>

                  {selected && !locked && (
                    <div className="space-y-2 border-l-2 border-line-strong pl-3">
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="block">
                          <span className="mb-1 block text-[11px] font-medium">
                            შეთანხმებული ფასი (₾, ერთეულზე) <span className="text-sale">*</span>
                          </span>
                          <input
                            inputMode="decimal"
                            value={priceInput}
                            onChange={(e) => { setPriceInput(e.target.value); setConfirming(null); }}
                            placeholder={String(original)}
                            className="h-8 w-28 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                          />
                        </label>
                        <p className="text-[11px] font-light text-black/70">
                          საწყისი: {money(original)} × {l.quantity} = {money(original * l.quantity)}
                        </p>
                      </div>

                      {priceInput.trim() !== "" && typed === null && (
                        <p className="text-[11px] text-sale">
                          ფასი უნდა იყოს 0-ზე მეტი რიცხვი.
                        </p>
                      )}
                      {change && (
                        <p className="text-[11px] font-light text-black/70">
                          ხაზის ჯამი: <strong className="font-semibold text-black">
                            {money(change.lineTotal)}
                          </strong>{" "}
                          {change.direction === "down" && change.percent !== null && (
                            <>· ფასდაკლება {money(change.delta)} ({change.percent}%)</>
                          )}
                          {change.direction === "up" && (
                            <>· ზრდა {money(-change.delta)}</>
                          )}
                          {change.direction === "same" && <>· ფასი არ იცვლება</>}
                        </p>
                      )}
                      {warning && (
                        <p className="border border-line-strong bg-white p-2 text-[11px] font-medium">
                          ⚠ {warning.text}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1">
                        {QUICK_REASONS.map((r) => (
                          <button
                            key={r}
                            onClick={() => { setQuickReason(r); setConfirming(null); }}
                            className={`border px-2 py-1 text-[11px] ${
                              quickReason === r
                                ? "border-black bg-black text-white"
                                : "border-line-strong bg-white"
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                      <input
                        value={priceComment}
                        onChange={(e) => { setPriceComment(e.target.value); setConfirming(null); }}
                        placeholder="კომენტარი (არჩევითი) — მაგ. კლიენტის ნომერი ან შეთანხმების დეტალი"
                        className="h-8 w-full max-w-md border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                      />

                      {confirming === "set" && typed !== null && change && (
                        <p className="border border-black bg-white p-2 text-[11px] leading-5">
                          დასადასტურებლად: <strong className="font-semibold">
                            {l.product_name_at_purchase}
                          </strong> — {money(current)} → {money(typed)} ერთეულზე,
                          ხაზის ჯამი {money(change.lineTotal)}. მიზეზი: „{reason}“.
                        </p>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => {
                            if (confirming !== "set") { setConfirming("set"); return; }
                            void send(
                              {
                                action: "price",
                                order_item_id: l.id,
                                price: typed,
                                reason,
                              },
                              "ფასი შეინახა.",
                            );
                          }}
                          disabled={
                            busy || typed === null || sameAsNow || !reasonAcceptable(reason)
                          }
                          className="eh-btn eh-btn--filled !h-8 !px-4 !text-[11px]"
                        >
                          {confirming === "set" ? "დადასტურება" : "შენახვა"}
                        </button>

                        {agreed !== null && (
                          <button
                            onClick={() => {
                              if (confirming !== "reset") { setConfirming("reset"); return; }
                              void send(
                                {
                                  action: "price-reset",
                                  order_item_id: l.id,
                                  reason,
                                },
                                "ფასი აღდგა საწყისზე.",
                              );
                            }}
                            disabled={busy || !reasonAcceptable(reason)}
                            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
                          >
                            {confirming === "reset"
                              ? `დადასტურება — ${money(original)}`
                              : "საწყის ფასზე დაბრუნება"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
            {lines.length === 0 && (
              <li className="py-2 text-[11px] font-light text-black/55">აქტიური პოზიცია არ არის.</li>
            )}
          </ul>
        </div>
      )}

      {open === "delivery" && (
        <div className="space-y-3 bg-surface p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="მიმღები" name="contact_name" delivery={delivery} fields={fields} set={setFields} />
            <Field label="ტელეფონი" name="phone" delivery={delivery} fields={fields} set={setFields} />
            <Field label="ელფოსტა" name="email" delivery={delivery} fields={fields} set={setFields} />
            <Field label="ქალაქი" name="delivery_city" delivery={delivery} fields={fields} set={setFields} />
            <Field label="მისამართი" name="delivery_address" delivery={delivery} fields={fields} set={setFields} />
            <Field label="შენიშვნა" name="note" delivery={delivery} fields={fields} set={setFields} />
          </div>
          <p className="text-[11px] font-light text-black/55">
            ცარიელი ველი არაფერს ცვლის. ნომრის შეცვლისას დადასტურება იკარგება და
            კლიენტს ხელახლა სჭირდება ვერიფიკაცია.
          </p>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">
              მიზეზი <span className="text-sale">*</span>
            </span>
            <input
              value={deliveryReason}
              onChange={(e) => setDeliveryReason(e.target.value)}
              placeholder="კლიენტმა მისამართი შეცვალა"
              className="h-8 w-full max-w-md border border-line-strong px-2 text-[12px] outline-none focus:border-black"
            />
          </label>
          <button
            onClick={() =>
              void send(
                { action: "delivery", fields: deliveryChanges, reason: deliveryReason },
                "მიწოდების მონაცემები განახლდა.",
              )
            }
            disabled={
              busy ||
              Object.keys(deliveryChanges).length === 0 ||
              deliveryReason.trim().length < 3
            }
            className="eh-btn eh-btn--filled !h-8 !px-4 !text-[11px]"
          >
            შენახვა
          </button>
        </div>
      )}

      {error && <p className="text-[12px] text-sale">{error}</p>}
      {done && <p className="text-[12px] text-black/70">{done}</p>}
    </div>
  );
}

function Field({
  label, name, delivery, fields, set,
}: {
  label: string;
  name: keyof DeliveryFields;
  delivery: DeliveryFields;
  fields: Record<string, string>;
  set: (f: (prev: Record<string, string>) => Record<string, string>) => void;
}) {
  const current = (delivery[name] ?? "") as string;
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium">{label}</span>
      <input
        value={fields[name] ?? current}
        onChange={(e) => set((f) => ({ ...f, [name]: e.target.value }))}
        className="h-8 w-full border border-line-strong px-2 text-[12px] outline-none focus:border-black"
      />
    </label>
  );
}
