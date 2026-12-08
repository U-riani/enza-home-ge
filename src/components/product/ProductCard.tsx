"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { productTitle } from "@/lib/share";
import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CardProduct } from "@/data/product-shape";
import { discountPercent, formatPrice } from "@/lib/format";
import { availabilityFor, shortAvailability } from "@/lib/availability";
import { AvailabilityBadge } from "./AvailabilityBadge";
import { HeartIcon } from "@/components/ui/Icons";
import { useStore } from "@/lib/store";
import { useCommercialState } from "@/lib/PricingProvider";
import { useLocale, useT } from "@/lib/LocaleProvider";
import { withLocale } from "@/lib/locale";
import { useLiveStock } from "@/lib/LiveStockProvider";

/**
 * Product card, measured against `.product-item` on the reference:
 *
 *   image 410×280 grid / 446×302 rail   badge inset 16px, translucent, dark text
 *   image → info gap 24px      name 24px/700, not uppercase
 *   what-is 12px/400 + 20px    price 16px/400 with superscript decimals
 *
 * The availability line is the one Georgian addition, set in the same 12px
 * light face as the rest of the meta so it reads as part of the system.
 */
export function ProductCard({
  product,
  priority,
  /**
   * Rail variant — the reference's `recommended-item`, measured live at 464px:
   *   photo 302 (mb 24) · title 32 (mb 5) · description 16 (mt 5, mb 20)
   *   · description-sub 16 (mb 20) · prices 24.
   * It carries no swatch row, so the Georgian stock line rides on the price
   * row instead of below it and costs no extra height.
   */
  rail,
  /**
   * How wide this card is drawn, so the browser can pick a source. It defaults
   * to the listing's wide ("room") grid; the compact grid and the rails pass
   * their own.
   */
  sizes = "(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw",
}: {
  product: CardProduct;
  priority?: boolean;
  rail?: boolean;
  sizes?: string;
}) {
  const [index, setIndex] = useState(0);
  const t = useT();
  const router = useRouter();
  const locale = useLocale();
  const { toggleWishlist, isWished } = useStore();
  // resolved through the pricing source of truth, not the catalogue field
  // resolved through the pricing source of truth; null until the owner
  // publishes an official Georgian price for this SKU
  // the same live figure the buy box uses, so a card and the page it links
  // to can never state two different quantities (§12)
  const cs = useCommercialState(product.sku, useLiveStock(product.sku));
  const priced = cs.priceKnown;
  const money = cs.price !== null ? formatPrice(cs.price) : null;
  const off = cs.discount;
  const wished = isWished(product.id);
  const availability = cs.availability;
  const href = `/p/${t(product.id)}`;
  const images = product.images.slice(0, 4);

  return (
    <article className="group relative">
      <div className="relative mb-6 overflow-hidden bg-surface">
        <div className="pointer-events-none absolute left-4 top-4 z-20 flex flex-col items-start gap-[6px]">
          {product.badge && (
            <span className="bg-line/80 px-[6px] pb-0 pt-[2px] text-[14px] font-semibold leading-6 text-black backdrop-blur-[2px]">
              {t(product.badge)}
            </span>
          )}
          {off && (
            <span className="bg-sale px-[6px] pb-0 pt-[2px] text-[14px] font-semibold leading-6 text-white">
              -{off}%
            </span>
          )}
          {product.video && (
            <span className="bg-black/70 px-[6px] pb-0 pt-[2px] text-[12px] font-medium leading-6 text-white">
              {t("ვიდეო")}
            </span>
          )}
        </div>

        <Link href={href} aria-label={`${t(product.name)} ${t(product.subtitle)}`}>
          <div className={`relative w-full ${rail ? "aspect-[446/302]" : "aspect-[410/280]"}`}>
            {images.map((src, i) => (
              <Image
                key={src}
                src={src}
                alt={productTitle(product.name, product.subtitle)}
                fill
                sizes={sizes}
                priority={priority && i === 0}
                loading={priority && i === 0 ? undefined : "lazy"}
                /*
                 * Frames after the first exist for the hover carousel, and the
                 * strips that drive it are `hidden lg:flex` — there is no hover
                 * on a phone. They were still stacked inside the visible box,
                 * so a phone lazy-loaded all four: four photos per card, for a
                 * gesture it cannot make. `hidden` gives them no box at all,
                 * and an element with no box never comes into view, so the
                 * browser never fetches them below lg.
                 */
                className={`object-cover transition-opacity duration-300 ${
                  i === index ? "opacity-100" : "opacity-0"
                } ${i > 0 ? "hidden lg:block" : ""}`}
              />
            ))}
          </div>
        </Link>

        {/* invisible strips page the gallery on hover, as on the reference */}
        {images.length > 1 && (
          <div className="absolute inset-0 z-10 hidden lg:flex">
            {images.map((_, i) => (
              <button
                key={i}
                tabIndex={-1}
                aria-hidden
                className="h-full flex-1"
                onMouseEnter={() => setIndex(i)}
                onMouseLeave={() => setIndex(0)}
                onClick={() => router.push(withLocale(locale, href))}
              />
            ))}
          </div>
        )}

        {images.length > 1 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center gap-[6px] opacity-0 transition-opacity group-hover:opacity-100">
            {images.map((_, i) => (
              <span
                key={i}
                className={`h-[6px] w-[6px] rounded-full transition-colors ${
                  i === index ? "bg-black" : "bg-black/25"
                }`}
              />
            ))}
          </div>
        )}
      </div>

      <div>
        <div className={`flex items-start justify-between gap-3 ${rail ? "mb-[5px]" : "mb-2"}`}>
          <Link href={href} className="min-w-0">
            <h3 className="eh-clamp-1 text-[24px] font-bold leading-8">{t(product.name)}</h3>
          </Link>
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={wished ? t("რჩეულებიდან ამოშლა") : t("რჩეულებში დამატება")}
            aria-pressed={wished}
            className={`mt-1 shrink-0 p-1 transition-colors ${
              wished ? "text-sale" : "text-black/55 hover:text-black"
            }`}
          >
            <HeartIcon size={22} filled={wished} />
          </button>
        </div>

        <p
          className={`eh-clamp-1 mb-5 text-[12px] leading-4 ${rail ? "mt-[5px]" : ""}`}
          title={t(product.subtitle)}
        >
          {t(product.subtitle)}
        </p>

        {/* the reference card always carries a second description line, so on
            rails the row is reserved even when a product has no feature text */}
        {(rail || product.features.length > 0) && (
          <p
            className={`mb-5 text-[12px] font-light leading-4 text-black/80 ${
              rail ? "eh-clamp-1" : "eh-clamp-2"
            }`}
          >
            {product.features.length > 0 ? product.features.map((f) => t(f)).join(", ") : "\u00a0"}
          </p>
        )}

        {!rail && product.colors.length > 0 && (
          <div className="mb-3 flex items-center gap-[6px]">
            {product.colors.map((c) => (
              <span
                key={t(c.name)}
                title={t(c.name)}
                className="h-[14px] w-[14px] rounded-full border border-black/15"
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        )}

        <div className={`flex flex-wrap items-baseline gap-x-3 ${rail ? "justify-between" : ""}`}>
          <span className="flex items-baseline gap-x-3">
            {priced && money ? (
              <>
                {cs.oldPrice !== null && (
                  <span className="text-[14px] font-light text-black/55 line-through">
                    {formatPrice(cs.oldPrice).major} ₾
                  </span>
                )}
                <span className={`text-[16px] leading-6 ${off ? "text-sale" : ""}`}>
                  {money.major}
                  <sup className="text-[11px]">,{money.minor}</sup> ₾
                </span>
              </>
            ) : (
              <span className="text-[13px] font-light leading-6 text-black/55">
                {t(cs.priceLabel ?? "")}
              </span>
            )}
          </span>
          {rail && (
            <AvailabilityBadge availability={availability} text={t(shortAvailability(availability))} />
          )}
        </div>

        {!rail && (
          <div className="mt-2">
            <AvailabilityBadge availability={availability} text={t(shortAvailability(availability))} />
          </div>
        )}
      </div>
    </article>
  );
}
