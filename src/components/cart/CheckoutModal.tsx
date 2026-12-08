"use client";

import { useState } from "react";
import { variantLabel } from "@/lib/variants";
import { useT } from "@/lib/LocaleProvider";
import { useDialog } from "@/lib/useDialog";
import { useStore } from "@/lib/store";
import {
  firstShortage, shortageText, type AvailabilityRow,
} from "@/lib/cart-availability";
import { formatPriceFlat } from "@/lib/format";
import { CloseIcon } from "@/components/ui/Icons";
import { useSiteConfig, usePaymentAvailability } from "@/lib/SiteConfigProvider";
import { onlinePaymentReady } from "@/lib/payment-methods";

/**
 * Checkout for a fully priced basket.
 *
 * Only the contact details and the quantities travel: the price of every line
 * and the total are computed on the server from the published price list, so
 * what the customer is charged cannot be edited on the way there.
 *
 * PAYMENT. Cash on delivery always; a Bank of Georgia card as well, but only
 * when the server says there is a gateway (§40) — `usePaymentAvailability()`,
 * never an environment variable, which a client component cannot read.
 *
 * Choosing the card does NOT pay here. The order is placed first and comes
 * back with the bank's own page to go to, so an abandoned payment leaves a
 * real order the sales team can still ring about rather than nothing at all.
 */
export function CheckoutModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { cartItems, cartTotal, clearCart, setQty } = useStore();
  const [busy, setBusy] = useState(false);
  const payment = usePaymentAvailability();
  const cardPossible = onlinePaymentReady(payment);
  const [method, setMethod] = useState<"CASH" | "BOG">("CASH");
  /** set when the order was placed but the card step could not be opened */
  const [cardFailed, setCardFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** §5.2: the one refusal the customer can fix themselves, on another page */
  const [needsPhone, setNeedsPhone] = useState(false);
  const [short, setShort] = useState<AvailabilityRow | null>(null);
  const [placed, setPlaced] = useState<{ number: string; total: number } | null>(null);

  /** the cart line a shortage refers to, so the message can use its name */
  const shortLine = short
    ? cartItems.find((i) => i.product.sku === short.sku) ?? null
    : null;

  // read, not written: `place_order()` charges from the same setting
  const { delivery: rule } = useSiteConfig();
  const delivery = cartTotal >= rule.freeOver || cartTotal === 0 ? 0 : rule.fee;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setShort(null);
    setNeedsPhone(false);
    const data = new FormData(e.currentTarget);
    try {
      // §20: ask before submitting, so a basket that cannot be filled says so
      // against the product rather than as a failed order. An unreachable
      // check is not a blocker — `place_order` checks again inside its own
      // transaction, and that one is authoritative (§21).
      const stock = await fetch("/api/cart/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cartItems.map(({ product, line }) => ({
            sku: product.sku, quantity: line.qty,
          })),
        }),
      })
        .then((r) => r.json() as Promise<{ rows?: AvailabilityRow[] | null }>)
        .catch(() => ({ rows: null }));
      const problem = firstShortage(stock.rows ?? []);
      if (problem) {
        setShort(problem);
        return;
      }

      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payment: cardPossible ? method : "CASH",
          items: cartItems.map(({ product, line }) => ({
            sku: product.sku,
            quantity: line.qty,
            colour: line.color ?? null,
          })),
          contact: {
            name: String(data.get("name") || ""),
            phone: String(data.get("phone") || ""),
            email: String(data.get("email") || ""),
            city: String(data.get("city") || ""),
            address: String(data.get("address") || ""),
            note: String(data.get("note") || ""),
          },
        }),
      });
      const json = (await res.json()) as
        | {
            ok: true;
            order: { order_number: string; total: number };
            payment?: { redirectUrl?: string; error?: string };
          }
        | { ok: false; error: string; shortage?: AvailabilityRow; needsPhone?: boolean };
      if (!res.ok || !json.ok) {
        // losing the last unit in the meantime is an ordinary outcome (§21)
        if ("shortage" in json && json.shortage) {
          setShort(json.shortage);
          return;
        }
        if ("needsPhone" in json && json.needsPhone) setNeedsPhone(true);
        setError("error" in json ? json.error : t("შეკვეთა ვერ გაფორმდა."));
        return;
      }
      /**
       * To the bank, and nothing else — not even clearing the basket. The
       * order is already recorded; the cart is emptied when the customer
       * comes back having paid, so a cancelled payment leaves them a basket
       * to try again with rather than an empty shop.
       */
      if (json.payment?.redirectUrl) {
        window.location.assign(json.payment.redirectUrl);
        return;
      }
      // the card could not be opened; the ORDER still exists, and saying so
      // is the whole point — see the route's own note
      if (json.payment?.error) setCardFailed(true);
      setPlaced({ number: json.order.order_number, total: json.order.total });
    } catch {
      setError(t("კავშირი ვერ შედგა — სცადეთ თავიდან."));
    } finally {
      setBusy(false);
    }
  };

  const panel = useDialog<HTMLDivElement>(true, onClose);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center">
      <button aria-label={t("დახურვა")} className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={t("შეკვეთის გაფორმება")}
        tabIndex={-1}
        className="eh-slide-down relative max-h-[92vh] w-full max-w-[560px] overflow-y-auto bg-white"
      >
        <header className="sticky top-0 flex items-center justify-between border-b border-line bg-white px-6 py-4">
          <span className="text-[14px] font-semibold uppercase tracking-[0.04em]">
            {t("შეკვეთის გაფორმება")}
          </span>
          <button onClick={onClose} aria-label={t("დახურვა")} className="p-1">
            <CloseIcon size={20} />
          </button>
        </header>

        {placed ? (
          <div className="px-6 py-10 text-center">
            <p className="eh-display text-[22px] leading-8">{t("შეკვეთა მიღებულია")}</p>
            <p className="mt-3 text-[13px] font-light text-black/70">
              {t("შეკვეთის ნომერი")}{" "}
              <strong className="font-medium text-black">{placed.number}</strong> ·{" "}
              {formatPriceFlat(placed.total)}
            </p>
            {cardFailed && (
              <p className="mt-3 border border-line bg-surface p-3 text-[12px] font-light leading-5">
                {t("ბარათით გადახდის გვერდი ვერ გაიხსნა, მაგრამ")}{" "}
                <strong className="font-medium">{t("შეკვეთა შენახულია")}</strong> —{" "}
                {t("ანაზღაურება მიწოდებისას მოხდება.")}
              </p>
            )}
            <p className="mt-3 text-[12px] font-light leading-5 text-black/60">
              {t("კონსულტანტი დაგიკავშირდებათ მარაგისა და მიწოდების ვადის დასადასტურებლად.")}
              {t("გადახდა ხდება მიწოდებისას.")}
            </p>
            <button
              onClick={() => { clearCart(); onClose(); }}
              className="eh-btn eh-btn--filled mt-6"
            >
              {t("დახურვა")}
            </button>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-line border-b border-line px-6">
              {cartItems.map(({ product, line, total }) => (
                <li key={`${t(product.id)}-${line.color ?? ""}`} className="flex justify-between gap-3 py-3">
                  <span className="text-[12px] font-light">
                    {t(product.name)}
                    {/* the size and the colour, the same way the basket and
                        the finished order say them — see `variantLabel` */}
                    {variantLabel({ size: product.dimensions.size, colour: line.color }) && (
                      <span className="text-black/55">
                        {" · "}
                        {variantLabel({ size: product.dimensions.size, colour: line.color })}
                      </span>
                    )}
                    <span className="text-black/55"> × {line.qty}</span>
                  </span>
                  <span className="shrink-0 text-[12px] font-medium">
                    {total === null ? "—" : formatPriceFlat(total)}
                  </span>
                </li>
              ))}
              <li className="flex justify-between py-3 text-[12px]">
                <span className="font-light text-black/65">{t("მიწოდება")}</span>
                <span className="font-medium">{delivery === 0 ? t("უფასო") : formatPriceFlat(delivery)}</span>
              </li>
              <li className="flex justify-between py-3">
                <span className="text-[13px] font-medium">{t("ჯამი")}</span>
                <span className="text-[16px] font-semibold">{formatPriceFlat(cartTotal + delivery)}</span>
              </li>
            </ul>

            <form onSubmit={submit} className="px-6 py-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("სახელი და გვარი*")}>
                  <input name="name" required className="eh-input" />
                </Field>
                <Field label={t("ტელეფონი*")}>
                  <input name="phone" required inputMode="tel" placeholder="+995 5XX XX XX XX" className="eh-input" />
                </Field>
                <Field label={t("ელფოსტა")}>
                  <input name="email" type="email" className="eh-input" />
                </Field>
                <Field label={t("ქალაქი")}>
                  <input name="city" defaultValue={t("თბილისი")} className="eh-input" />
                </Field>
                <div className="sm:col-span-2">
                  <Field label={t("მიწოდების მისამართი*")}>
                    <input name="address" required className="eh-input" />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label={t("კომენტარი")}>
                    <input name="note" placeholder={t("სასურველი დრო, სართული, ლიფტი…")} className="eh-input" />
                  </Field>
                </div>
              </div>

              {cardPossible ? (
                <fieldset className="mt-4 border border-line p-3">
                  <legend className="px-1 text-[11px] font-semibold uppercase tracking-[0.04em]">
                    {t("გადახდის მეთოდი")}
                  </legend>
                  {([
                    ["CASH", t("ნაღდი ანგარიშსწორება მიწოდებისას"), t("კურიერს გადაუხდით პროდუქციის მიღებისას.")],
                    ["BOG", t("ბარათით ახლავე — საქართველოს ბანკი"), t("გადახდა ბანკის დაცულ გვერდზე; ბარათის მონაცემები ჩვენამდე არ აღწევს.")],
                  ] as const).map(([id, label, hint]) => (
                    <label key={id} className="flex cursor-pointer gap-3 py-2">
                      <input
                        type="radio"
                        name="method"
                        value={id}
                        checked={method === id}
                        onChange={() => setMethod(id)}
                        className="mt-[3px] h-4 w-4 shrink-0 accent-black"
                      />
                      <span>
                        <span className="block text-[12px] font-medium">{label}</span>
                        <span className="block text-[11px] font-light leading-4 text-black/70">{hint}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <p className="mt-4 bg-surface p-3 text-[12px] font-light leading-5 text-black/70">
                  {t("გადახდის მეთოდი:")} <strong className="font-medium text-black">{t("ნაღდი ანგარიშსწორება მიწოდებისას")}</strong>.
                </p>
              )}

              {short && (
                <div className="mt-3 border border-line bg-surface p-3">
                  <p className="text-[12px] font-light leading-5">
                    {shortageText(short, shortLine?.product.name)}
                  </p>
                  {(short.available ?? 0) > 0 && shortLine && (
                    <button
                      type="button"
                      onClick={() => {
                        setQty(shortLine.line.id, short.available ?? 1);
                        setShort(null);
                      }}
                      className="eh-btn eh-btn--outlined mt-2 !h-8 !px-3 !text-[11px]"
                    >
                      {t("რაოდენობის შემცირება")} {short.available}{t("-მდე")}
                    </button>
                  )}
                </div>
              )}

              {error && <p className="mt-3 text-[12px] text-sale">{error}</p>}
              {needsPhone && (
                <a
                  href="/account"
                  className="mt-2 inline-block text-[12px] font-medium underline underline-offset-2"
                >
                  {t("ნომრის დადასტურება ანგარიშის გვერდზე")}
                </a>
              )}

              <button type="submit" disabled={busy} className="eh-btn eh-btn--filled mt-4 w-full">
                {busy ? t("იგზავნება…") : t("შეკვეთის დადასტურება")}
              </button>
              <p className="mt-3 text-center text-[11px] font-light leading-4 text-black/55">
                {t("შეკვეთის მიღების შემდეგ კონსულტანტი დაგიკავშირდებათ მარაგისა და")}
                {t("მიწოდების ვადის დასადასტურებლად.")}
              </p>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium">{label}</span>
      {children}
    </label>
  );
}
