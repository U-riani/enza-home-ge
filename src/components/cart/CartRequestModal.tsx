"use client";

import { useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { useDialog } from "@/lib/useDialog";
import { useStore } from "@/lib/store";
import { formatPriceFlat } from "@/lib/format";
import { availabilityForQuantity } from "@/lib/availability";
import { liveQuantity } from "@/lib/commerce";
import { useLiveStockFor } from "@/lib/LiveStockProvider";
import { PRICE_UNKNOWN_LABEL } from "@/lib/pricing-types";
import { CloseIcon } from "@/components/ui/Icons";

/**
 * Asks the sales team to call back about a whole basket.
 *
 * The cart's button used to be a dead end: it was enabled whenever the basket
 * was priced and pressing it did nothing, under a line promising that "payment
 * is processed over a secure SSL channel". There is no checkout and no payment
 * provider yet, so the honest action is the one the product page already
 * offers — leave a number and be called back — applied to the whole basket.
 *
 * It records exactly what the customer sees, prices included, so the sales team
 * can quote the same figures back.
 */
export function CartRequestModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { cartItems, cartTotal, hasUnpricedLines, clearCart } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  // the same figures the rest of the site reads, so the hint below describes
  // the basket the sales team will actually see (§12, §17)
  const live = useLiveStockFor(cartItems.map((i) => i.product.sku));

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const data = new FormData(e.currentTarget);

    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "CART",
          items: cartItems.map(({ product, line, unitPrice }) => ({
            sku: product.sku,
            name: `${t(product.name)} ${t(product.subtitle)}`.trim(),
            quantity: line.qty,
            color: line.color ?? null,
            unitPrice,
            url: `${window.location.origin}/p/${t(product.id)}`,
          })),
          fullName: String(data.get("fullName") || ""),
          phone: String(data.get("phone") || ""),
          email: String(data.get("email") || ""),
          comment: String(data.get("comment") || ""),
          // the basket's own availability is per line; the summary carries the
          // worst case the sales team should expect to discuss
          availabilityState: cartItems.some(
            (i) =>
              availabilityForQuantity(
                i.product.sku, liveQuantity(live[i.product.sku]),
              ).state === "unknown",
          )
            ? "unknown"
            : null,
          priceKnown: !hasUnpricedLines,
          totalPrice: cartTotal > 0 ? cartTotal : null,
          sourceUrl: `${window.location.origin}/cart`,
        }),
      });
      const result = (await res.json()) as
        | { ok: true; reference: string }
        | { ok: false; error: string };
      if (!res.ok || !result.ok) {
        setError(("error" in result && result.error) || t("მოთხოვნა ვერ გაიგზავნა."));
      } else {
        setReference(result.reference);
      }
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
        aria-label={t("შეკვეთის მოთხოვნა")}
        tabIndex={-1}
        className="eh-slide-down relative max-h-[92vh] w-full max-w-[560px] overflow-y-auto bg-white"
      >
        <header className="sticky top-0 flex items-center justify-between border-b border-line bg-white px-6 py-4">
          <span className="text-[14px] font-semibold uppercase tracking-[0.04em]">
            {t("შეკვეთის მოთხოვნა")}
          </span>
          <button onClick={onClose} aria-label={t("დახურვა")} className="p-1">
            <CloseIcon size={20} />
          </button>
        </header>

        {reference ? (
          <div className="px-6 py-10 text-center">
            <p className="eh-display text-[22px] leading-8">{t("მოთხოვნა მიღებულია")}</p>
            <p className="mt-3 text-[13px] font-light text-black/70">
              {t("თქვენი მოთხოვნის ნომერია")}{" "}
              <strong className="font-medium text-black">{reference}</strong>. {t("ჩვენი")}
              {t("კონსულტანტი დაგიკავშირდებათ სამუშაო დღის განმავლობაში.")}
            </p>
            <p className="mt-4 text-[11px] font-light leading-4 text-black/55">
              {t("გადახდა ამ ეტაპზე არ ხორციელდება — ფასი, მარაგი და მიწოდების ვადა")}
              {t("კონსულტანტთან დასტურდება.")}
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <button
                onClick={() => {
                  clearCart();
                  onClose();
                }}
                className="eh-btn eh-btn--filled"
              >
                {t("კალათის გასუფთავება")}
              </button>
              <button onClick={onClose} className="eh-btn eh-btn--outlined">
                {t("დახურვა")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-line border-b border-line px-6">
              {cartItems.map(({ product, line, total }) => (
                <li key={`${t(product.id)}-${line.color ?? ""}`} className="flex justify-between gap-3 py-3">
                  <span className="text-[12px] font-light">
                    {t(product.name)}
                    {line.color && <span className="text-black/55"> · {line.color}</span>}
                    <span className="text-black/55"> × {line.qty}</span>
                  </span>
                  <span className="shrink-0 text-[12px] font-medium">
                    {total === null ? (
                      <span className="font-light text-black/55">{PRICE_UNKNOWN_LABEL}</span>
                    ) : (
                      formatPriceFlat(total)
                    )}
                  </span>
                </li>
              ))}
            </ul>

            <form onSubmit={onSubmit} className="px-6 py-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("სახელი და გვარი*")}>
                  <input
                    name="fullName"
                    required
                    className="h-11 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black"
                  />
                </Field>
                <Field label={t("ტელეფონი*")}>
                  <input
                    name="phone"
                    required
                    inputMode="tel"
                    placeholder="+995 5XX XX XX XX"
                    className="h-11 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black"
                  />
                </Field>
                <Field label={t("ელფოსტა")}>
                  <input
                    name="email"
                    type="email"
                    className="h-11 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black"
                  />
                </Field>
                <Field label={t("მისამართი / კომენტარი")}>
                  <input
                    name="comment"
                    placeholder={t("მიწოდების მისამართი, სასურველი დრო…")}
                    className="h-11 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black"
                  />
                </Field>
              </div>

              {error && <p className="mt-3 text-[12px] text-sale">{error}</p>}

              <button type="submit" disabled={busy} className="eh-btn eh-btn--filled mt-5 w-full">
                {busy ? t("იგზავნება…") : t("მოთხოვნის გაგზავნა")}
              </button>
              <p className="mt-3 text-center text-[11px] font-light leading-4 text-black/55">
                {t("ეს არის შეკვეთის მოთხოვნა და არა გადახდა. კონსულტანტი დაგიკავშირდებათ")}
                {t("მარაგის, ფასისა და მიწოდების დასადასტურებლად.")}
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
