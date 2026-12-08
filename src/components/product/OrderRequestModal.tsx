"use client";

import Image from "next/image";
import { useT } from "@/lib/LocaleProvider";
import { useEffect, useState } from "react";
import { useDialog } from "@/lib/useDialog";
import { formatPriceFlat } from "@/lib/format";
import { submitOrderRequest, useOrder } from "@/lib/orders";
import { CloseIcon } from "@/components/ui/Icons";
import { useCommercialState } from "@/lib/PricingProvider";

/**
 * Order request form. Collects the fields the client listed and states plainly
 * that this is a request, not a paid order.
 */
export function OrderRequestModal() {
  const t = useT();
  const { product, close, quantity, color, availability } = useOrder();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const [qty, setQty] = useState(quantity);

  useEffect(() => {
    setQty(quantity);
    setReference(null);
    setError(null);
  }, [quantity, product]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    if (product) {
      window.addEventListener("keydown", onKey);
      document.body.style.overflow = "hidden";
    }
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [product, close]);

  // hook order must stay stable across renders, so this resolves before the
  // early return; an empty sku simply yields the unknown state
  const cs = useCommercialState(product?.sku ?? "");

  const panel = useDialog<HTMLDivElement>(Boolean(product && availability), close);

  if (!product || !availability) return null;

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const data = new FormData(e.currentTarget);
    const res = await submitOrderRequest({
      sku: product.sku,
      productId: product.id,
      productName: `${t(product.name)} ${t(product.subtitle)}`.trim(),
      productUrl:
        (typeof window !== "undefined" ? window.location.origin : "") + `/p/${t(product.id)}`,
      quantity: qty,
      color,
      fullName: String(data.get("fullName") || ""),
      phone: String(data.get("phone") || ""),
      email: String(data.get("email") || ""),
      comment: String(data.get("comment") || ""),
      availabilityState: availability.state,
      leadTime: availability.leadTime,
      priceKnown: cs.priceKnown,
      price: cs.price,
    });
    setBusy(false);
    if (res.ok) setReference(res.reference);
    else setError(res.error);
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center">
      <button aria-label={t("დახურვა")} className="absolute inset-0 bg-black/45" onClick={close} />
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
          <button onClick={close} aria-label={t("დახურვა")} className="p-1">
            <CloseIcon size={20} />
          </button>
        </header>

        <div className="flex gap-4 border-b border-line px-6 py-5">
          {product.images[0] && (
            <Image
              src={product.images[0]}
              alt={t(product.name)}
              width={110}
              height={75}
              className="h-[75px] w-[110px] shrink-0 bg-surface object-cover"
            />
          )}
          <div className="min-w-0">
            <p className="text-[13px] font-semibold">{t(product.name)}</p>
            <p className="eh-clamp-2 text-[12px] font-light text-black/65">{t(product.subtitle)}</p>
            <p className="mt-1 text-[12px] font-light text-black/55">
              {t("კოდი:")} <span className="text-black">{product.sku}</span>
            </p>
            <p className="mt-1 text-[13px] font-medium">
              {cs.price !== null ? (
                formatPriceFlat(cs.price)
              ) : (
                <span className="font-light text-black/55">{t(cs.priceLabel ?? "")}</span>
              )}
            </p>
          </div>
        </div>

        <div className="border-b border-line bg-surface px-6 py-3">
          <p className="text-[12px] font-medium">{t(availability.label)}</p>
          {availability.note && (
            <p className="text-[12px] font-light text-black/65">{t(availability.note)}</p>
          )}
        </div>

        {reference ? (
          <div className="px-6 py-10 text-center">
            <p className="eh-display text-[22px] leading-8">{t("მოთხოვნა მიღებულია")}</p>
            <p className="mt-3 text-[13px] font-light text-black/70">
              {t("თქვენი მოთხოვნის ნომერია")} <strong className="font-medium text-black">{reference}</strong>.
              {t("ჩვენი კონსულტანტი დაგიკავშირდებათ სამუშაო დღის განმავლობაში.")}
            </p>
            <p className="mt-4 text-[11px] font-light leading-4 text-black/55">
              {t("გადახდა ამ ეტაპზე არ ხორციელდება — ფასი და ვადა კონსულტანტთან დასტურდება.")}
            </p>
            <button onClick={close} className="eh-btn eh-btn--filled mt-6">{t("დახურვა")}</button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="px-6 py-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("რაოდენობა")}>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                  className="h-11 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black"
                />
              </Field>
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
              <div className="sm:col-span-2">
                <Field label={t("კომენტარი")}>
                  <textarea
                    name="comment"
                    rows={3}
                    placeholder={t("ფერი, ქსოვილი, მიწოდების სასურველი დრო…")}
                    className="w-full border border-line-strong px-3 py-2 text-[13px] outline-none focus:border-black"
                  />
                </Field>
              </div>
            </div>

            {error && <p className="mt-3 text-[12px] text-sale">{error}</p>}

            <button type="submit" disabled={busy} className="eh-btn eh-btn--filled mt-5 w-full">
              {busy ? t("იგზავნება…") : t("მოთხოვნის გაგზავნა")}
            </button>
            <p className="mt-3 text-center text-[11px] font-light leading-4 text-black/55">
              {t("ეს არის შეკვეთის მოთხოვნა და არა გადახდა. ფასი და ვადა დასტურდება")}
              {t("კონსულტანტთან დაკავშირების შემდეგ.")}
            </p>
          </form>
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
