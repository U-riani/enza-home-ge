"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useT } from "@/lib/LocaleProvider";
import Image from "next/image";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { CartRequestModal } from "@/components/cart/CartRequestModal";
import { CheckoutModal } from "@/components/cart/CheckoutModal";
import { useSiteConfig } from "@/lib/SiteConfigProvider";
import { formatPriceFlat } from "@/lib/format";
import { PRICE_UNKNOWN_LABEL } from "@/lib/pricing-types";
import { shortagesFor, shortageText } from "@/lib/cart-availability";
import { useLiveStockFor } from "@/lib/LiveStockProvider";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { MinusIcon, PlusIcon, TrashIcon, TruckIcon } from "@/components/ui/Icons";


export default function CartPage() {
  const t = useT();
  const [requesting, setRequesting] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const { cartItems, cartTotal, hasUnpricedLines, setQty, removeFromCart, clearCart, ready } =
    useStore();
  // the same row the order total is computed from, so the summary cannot
  // promise a delivery charge the order will not honour
  const { delivery } = useSiteConfig();
  const shipping = cartTotal >= delivery.freeOver || cartTotal === 0 ? 0 : delivery.fee;
  const remaining = Math.max(0, delivery.freeOver - cartTotal);

  /**
   * §20: what cannot be filled, said here rather than after the form.
   *
   * The authoritative check runs in the database when the checkout is
   * submitted — which meant a customer whose basket was short typed a name, a
   * phone number, a city and an address before anything told them. The live
   * figure is already on this page's cards, so the basket can say it now. It
   * stays a warning: §21 says stock moves and the server decides, so a figure
   * a few seconds old must never refuse a valid order.
   */
  const live = useLiveStockFor(cartItems.map((i) => i.product.sku));
  const shortages = shortagesFor(
    cartItems.map((i) => ({ sku: i.product.sku, quantity: i.line.qty })),
    live,
  );

  return (
    <section className="eh-container pb-16">
      <Breadcrumb trail={[{ label: t("კალათა") }]} />
      <h1 className="eh-display pb-8 text-[27px] leading-9 lg:text-[36px]">{t("ჩემი კალათა")}</h1>

      {!ready ? (
        <div className="py-24 text-center text-[14px] font-light text-black/55">{t("იტვირთება…")}</div>
      ) : cartItems.length === 0 ? (
        <div className="border border-line py-24 text-center">
          <p className="text-[16px] font-light text-black/70">{t("თქვენი კალათა ცარიელია.")}</p>
          <p className="mt-2 text-[13px] font-light text-black/55">
            {t("დაათვალიერეთ კოლექციები და დაამატეთ თქვენთვის სასურველი ნივთები.")}
          </p>
          <Link href="/products/soft" className="eh-btn eh-btn--filled mt-6">
            {t("შოპინგის დაწყება")}
          </Link>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <ul className="divide-y divide-line border-y border-line">
              {cartItems.map(({ product, line, total }) => (
                <li key={t(product.id)} className="flex flex-wrap gap-4 py-5">
                  <Link href={`/p/${t(product.id)}`} className="shrink-0">
                    <Image
                      src={product.images[0]}
                      alt={t(product.name)}
                      width={148}
                      height={100}
                      className="h-[100px] w-[148px] bg-surface object-cover"
                    />
                  </Link>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                    <div>
                      <Link href={`/p/${t(product.id)}`} className="text-[14px] font-semibold">
                        {t(product.name)}
                      </Link>
                      <p className="text-[12px] font-light text-black/65">{t(product.subtitle)}</p>
                      {/* which size is in the basket — the same line the
                          drawer draws, because the cart page is where an
                          order is actually reviewed (0041) */}
                      {product.dimensions.size && (
                        <p className="text-[12px] font-light text-black/55">
                          {t("ზომა")}: {product.dimensions.size}
                        </p>
                      )}
                      {line.color && (
                        <p className="text-[12px] font-light text-black/55">{t("ფერი")}: {line.color}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex h-9 items-center border border-line-strong">
                        <button
                          onClick={() => setQty(product.id, line.qty - 1)}
                          aria-label={t("შემცირება")}
                          className="flex h-full w-9 items-center justify-center"
                        >
                          <MinusIcon size={15} />
                        </button>
                        <span className="w-8 text-center text-[13px]">{line.qty}</span>
                        <button
                          onClick={() => setQty(product.id, line.qty + 1)}
                          aria-label={t("გაზრდა")}
                          className="flex h-full w-9 items-center justify-center"
                        >
                          <PlusIcon size={15} />
                        </button>
                      </div>
                      <span className="text-[16px] font-medium">
                        {total === null ? (
                          <span className="text-[13px] font-light text-black/55">{PRICE_UNKNOWN_LABEL}</span>
                        ) : (
                          formatPriceFlat(total)
                        )}
                      </span>
                    </div>
                  </div>

                  {shortages[product.sku] && (
                    <div className="order-last w-full border border-sale bg-[#fdf1f1] p-3">
                      <p className="text-[12px] font-light leading-5">
                        {shortageText(shortages[product.sku], product.name)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-3">
                        {(shortages[product.sku].available ?? 0) > 0 && (
                          <button
                            onClick={() => setQty(product.id, shortages[product.sku].available ?? 1)}
                            className="text-[12px] font-medium underline underline-offset-2"
                          >
                            {t("რაოდენობის შემცირება")} {shortages[product.sku].available}{t("-მდე")}
                          </button>
                        )}
                        <button
                          onClick={() => removeFromCart(product.id)}
                          className="text-[12px] font-light underline underline-offset-2 text-black/60"
                        >
                          {t("კალათიდან ამოღება")}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    onClick={() => removeFromCart(product.id)}
                    aria-label={`${t(product.name)} — ${t("ამოშლა")}`}
                    className="h-fit p-1 text-black/55 hover:text-sale"
                  >
                    <TrashIcon size={18} />
                  </button>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap gap-4 pt-5">
              <Link href="/products/soft" className="text-[12px] font-light underline underline-offset-4">
                {t("შოპინგის გაგრძელება")}
              </Link>
              <button
                onClick={clearCart}
                className="text-[12px] font-light text-black/55 underline underline-offset-4 hover:text-sale"
              >
                {t("კალათის გასუფთავება")}
              </button>
            </div>
          </div>

          <aside className="eh-under-header h-fit border border-line p-6 lg:sticky">
            <h2 className="mb-5 text-[14px] font-semibold uppercase tracking-[0.04em]">
              {t("შეკვეთის შეჯამება")}
            </h2>
            <dl className="space-y-3 text-[13px]">
              <div className="flex justify-between">
                <dt className="font-light text-black/65">{t("პროდუქციის ღირებულება")}</dt>
                <dd>{formatPriceFlat(cartTotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="font-light text-black/65">{t("მიწოდება")}</dt>
                <dd>{shipping === 0 ? t("უფასო") : formatPriceFlat(shipping)}</dd>
              </div>
            </dl>

            {remaining > 0 && (
              <p className="mt-4 flex items-start gap-2 bg-surface p-3 text-[12px] font-light text-black/70">
                <TruckIcon size={18} className="mt-[1px] shrink-0" />
                {t("დაამატეთ კიდევ")} {formatPriceFlat(remaining)}{" "}
                {t("და მიწოდება უფასო იქნება.")}
              </p>
            )}

            <div className="mt-5 flex items-baseline justify-between border-t border-line pt-4">
              <span className="text-[14px] font-medium">{t("ჯამი")}</span>
              <span className="text-[20px] font-semibold">{formatPriceFlat(cartTotal + shipping)}</span>
            </div>

            {hasUnpricedLines && (
              <p className="mt-5 bg-surface p-3 text-[12px] font-light leading-4 text-black/70">
                {t("კალათაში არის პროდუქტი, რომლის ფასიც დასადასტურებელია. ჯამი მხოლოდ")}
                {t("დადასტურებული ფასის მქონე პროდუქტებს ითვლის — შეკვეთის გასაფორმებლად")}
                {t("გთხოვთ დაგვიკავშირდეთ.")}
              </p>
            )}
            {/* A fully priced basket can become a real order. One with a line
                whose price is not published cannot be costed, so it routes to
                the callback instead — that is exactly the basket the sales
                team most needs to hear about. */}
            {hasUnpricedLines ? (
              <>
                <button
                  onClick={() => setRequesting(true)}
                  disabled={cartItems.length === 0}
                  className="eh-btn eh-btn--filled mt-5 w-full disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {t("შეკვეთის მოთხოვნა")}
                </button>
                <p className="mt-3 text-center text-[11px] font-light leading-4 text-black/55">
                  {t("კალათაში ფასდაუდგენელი პოზიციაა — კონსულტანტი დაგიკავშირდებათ.")}
                </p>
              </>
            ) : (
              <>
                <button
                  onClick={() => setCheckingOut(true)}
                  disabled={cartItems.length === 0}
                  className="eh-btn eh-btn--filled mt-5 w-full disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {t("შეკვეთის გაფორმება")}
                </button>
                <p className="mt-3 text-center text-[11px] font-light leading-4 text-black/55">
                  {t("გადახდა ნაღდით მიწოდებისას — ონლაინ გადახდა მალე დაემატება.")}
                </p>
              </>
            )}
          </aside>
        </div>
      )}
      {requesting && <CartRequestModal onClose={() => setRequesting(false)} />}
      {checkingOut && <CheckoutModal onClose={() => setCheckingOut(false)} />}
    </section>
  );
}
