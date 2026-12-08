"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useT } from "@/lib/LocaleProvider";
import Image from "next/image";
import { useEffect } from "react";
import { useDialog } from "@/lib/useDialog";
import { useStore } from "@/lib/store";
import { formatPriceFlat } from "@/lib/format";
import { PRICE_UNKNOWN_LABEL } from "@/lib/pricing-types";
import { shortagesFor, shortageText } from "@/lib/cart-availability";
import { useLiveStockFor } from "@/lib/LiveStockProvider";
import { CloseIcon, MinusIcon, PlusIcon, TrashIcon } from "@/components/ui/Icons";

/** Mini-basket popup — the reference's `pz-mini-basket -type-popup`. */
export function CartDrawer() {
  const { drawerOpen, closeDrawer, cartItems, cartCount, cartTotal, hasUnpricedLines, setQty, removeFromCart } =
    useStore();

  // §20: the same warning the cart page carries, at the moment the basket is
  // actually looked at. A warning, not a block — the server decides (§21).
  const t = useT();
  const live = useLiveStockFor(cartItems.map((i) => i.product.sku));
  const shortages = shortagesFor(
    cartItems.map((i) => ({ sku: i.product.sku, quantity: i.line.qty })),
    live,
  );

  // Escape and focus are `useDialog`'s job now; this one only stops the page
  // behind from scrolling while the drawer is open
  useEffect(() => {
    if (drawerOpen) document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [drawerOpen]);

  const panel = useDialog<HTMLDivElement>(drawerOpen, closeDrawer);

  if (!drawerOpen) return null;

  return (
    <div className="fixed inset-0 z-[80]">
      <button aria-label={t("დახურვა")} className="absolute inset-0 bg-black/40" onClick={closeDrawer} />
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={t("ჩემი კალათა")}
        tabIndex={-1}
        className="eh-slide-down absolute right-0 top-0 flex h-full w-full max-w-[400px] flex-col bg-white"
      >
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line px-5">
          <div className="flex items-baseline gap-2">
            <span className="text-[14px] font-semibold uppercase tracking-[0.03em]">{t("ჩემი კალათა")}</span>
            <span className="text-[12px] font-light text-black/55">{cartCount} {t("პროდუქტი")}</span>
          </div>
          <button onClick={closeDrawer} aria-label={t("დახურვა")} className="p-2">
            <CloseIcon size={20} />
          </button>
        </header>

        {cartItems.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <p className="text-[14px] font-light text-black/60">{t("თქვენი კალათა ცარიელია.")}</p>
            <button onClick={closeDrawer} className="eh-btn eh-btn--outlined">
              {t("შოპინგის გაგრძელება")}
            </button>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-line overflow-y-auto">
              {cartItems.map(({ product, line, total }) => (
                <li key={t(product.id)} className="flex gap-3 p-5">
                  <Link href={`/p/${t(product.id)}`} onClick={closeDrawer} className="shrink-0">
                    <Image
                      src={product.images[0]}
                      alt={t(product.name)}
                      width={96}
                      height={65}
                      className="h-[65px] w-[96px] bg-surface object-cover"
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/p/${t(product.id)}`}
                      onClick={closeDrawer}
                      className="text-[12px] font-semibold uppercase"
                    >
                      {t(product.name)}
                    </Link>
                    <p className="eh-clamp-1 text-[11px] font-light text-black/60">
                      {t(product.subtitle)}
                    </p>
                    {/**
                      * WHICH SIZE IS IN THE BASKET (owner's request, 2026-12-02).
                      *
                      * Each size is its own product, so the line already held
                      * the right one — but the basket showed only the name,
                      * and a name like „მატრასი" does not say 160x200. A
                      * product whose name happens to carry its size („SOVENE
                      * … 140x200") hid this from view.
                      */}
                    {product.dimensions.size && (
                      <p className="text-[11px] font-light text-black/55">
                        {t("ზომა")}: {product.dimensions.size}
                      </p>
                    )}
                    {line.color && (
                      <p className="text-[11px] font-light text-black/55">{t("ფერი")}: {line.color}</p>
                    )}
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-center border border-line-strong">
                        <button
                          onClick={() => setQty(product.id, line.qty - 1)}
                          aria-label={t("შემცირება")}
                          className="flex h-7 w-7 items-center justify-center"
                        >
                          <MinusIcon size={14} />
                        </button>
                        <span className="w-7 text-center text-[12px]">{line.qty}</span>
                        <button
                          onClick={() => setQty(product.id, line.qty + 1)}
                          aria-label={t("გაზრდა")}
                          className="flex h-7 w-7 items-center justify-center"
                        >
                          <PlusIcon size={14} />
                        </button>
                      </div>
                      <span className="text-[13px] font-medium">
                        {total === null ? (
                          <span className="font-light text-black/55">{PRICE_UNKNOWN_LABEL}</span>
                        ) : (
                          formatPriceFlat(total)
                        )}
                      </span>
                    </div>
                    {shortages[product.sku] && (
                      <div className="mt-2 border border-sale bg-[#fdf1f1] p-2">
                        <p className="text-[11px] font-light leading-4">
                          {shortageText(shortages[product.sku], product.name)}
                        </p>
                        {(shortages[product.sku].available ?? 0) > 0 && (
                          <button
                            onClick={() => setQty(product.id, shortages[product.sku].available ?? 1)}
                            className="mt-1 text-[11px] font-medium underline underline-offset-2"
                          >
                            {shortages[product.sku].available}{t("-მდე შემცირება")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => removeFromCart(product.id)}
                    aria-label={`${t(product.name)} — ${t("კალათიდან ამოღება")}`}
                    className="h-fit p-1 text-black/55 hover:text-sale"
                  >
                    <TrashIcon size={16} />
                  </button>
                </li>
              ))}
            </ul>

            <div className="shrink-0 border-t border-line p-5">
              <div className="mb-4 flex items-center justify-between text-[14px]">
                <span className="font-light">{t("ჯამი")}</span>
                <span className="font-semibold">{formatPriceFlat(cartTotal)}</span>
              </div>
              {hasUnpricedLines && (
                <p className="mb-4 bg-surface p-3 text-[12px] font-light leading-4 text-black/70">
                  {t("კალათაში არის პროდუქტი დასადასტურებელი ფასით — ჯამში არ არის")}
                  {t("გათვალისწინებული.")}
                </p>
              )}
              <Link href="/cart" onClick={closeDrawer} className="eh-btn eh-btn--filled w-full">
                {t("კალათაზე გადასვლა")}
              </Link>
              <button onClick={closeDrawer} className="eh-btn eh-btn--ghost mt-2 w-full text-[12px] font-light underline underline-offset-4">
                {t("შოპინგის გაგრძელება")}
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
