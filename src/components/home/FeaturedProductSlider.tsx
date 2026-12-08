"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useT } from "@/lib/LocaleProvider";
import { productTitle } from "@/lib/share";
import Image from "next/image";
import { useState } from "react";
import type { CardProduct } from "@/data/product-shape";
import { discountPercent, formatPrice } from "@/lib/format";
import { availabilityFor, shortAvailability } from "@/lib/availability";
import { AvailabilityBadge } from "@/components/product/AvailabilityBadge";
import { ChevronLeft, ChevronRight } from "@/components/ui/Icons";
import { useCommercialState } from "@/lib/PricingProvider";
import { useLiveStock } from "@/lib/LiveStockProvider";

/**
 * "New product" slider — the reference shows one large horizontal card per
 * view (`per-view="1"`, image ~448×300 beside the product information) with dot
 * pagination, rather than a multi-card rail.
 */
export function FeaturedProductSlider({
  title,
  subtitle,
  products,
}: {
  title: string;
  subtitle?: string;
  products: CardProduct[];
}) {
  const t = useT();
  const [i, setI] = useState(0);
  if (products.length === 0) return null;

  const n = products.length;
  const go = (next: number) => setI(((next % n) + n) % n);
  const p = products[i];
  const cs = useCommercialState(p.sku, useLiveStock(p.sku));
  const priced = cs.priceKnown;
  const money = cs.price !== null ? formatPrice(cs.price) : null;
  const off = cs.discount;
  const a = cs.availability;

  // the reference band is 547px
  return (
    <section className="py-8 lg:min-h-[547px] lg:py-[34px]" aria-label={title}>
      <div className="eh-container lg:flex lg:h-full lg:flex-col lg:justify-center">
        <div className="mb-6 text-center">
          <h2 className="text-[20px] font-bold leading-8 lg:text-[24px]">{title}</h2>
          {subtitle && <p className="mt-1 text-[13px] font-light text-black/60">{subtitle}</p>}
        </div>

        <div className="relative mx-auto max-w-[900px]">
          <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,448fr)_minmax(0,400fr)]">
            <Link href={`/p/${t(p.id)}`} className="block overflow-hidden bg-surface">
              {/* the surface colour stands in when a product has no photo */}
              {p.images[0] && (
              <Image
                src={p.images[0]}
                alt={productTitle(p.name, p.subtitle)}
                width={448}
                height={300}
                className="aspect-[448/300] w-full object-cover"
              />
              )}
            </Link>

            <div className="min-w-0">
              {p.badge && (
                <span className="mb-2 inline-block bg-line/80 px-[6px] pt-[2px] text-[14px] font-semibold leading-6">
                  {p.badge}
                </span>
              )}
              <Link href={`/p/${t(p.id)}`}>
                <h3 className="text-[24px] font-bold leading-8">{t(p.name)}</h3>
              </Link>
              <p className="mt-1 text-[12px] leading-4">{t(p.subtitle)}</p>
              {p.features.length > 0 && (
                <p className="eh-clamp-2 mt-3 text-[12px] font-light leading-4 text-black/80">
                  {p.features.join(", ")}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-baseline gap-x-3">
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
              </div>
              <div className="mt-2">
                <AvailabilityBadge availability={a} text={t(shortAvailability(a))} />
              </div>
              <Link href={`/p/${t(p.id)}`} className="eh-btn eh-btn--outlined mt-5">
                {t("დეტალურად")}
              </Link>
            </div>
          </div>

          <button
            onClick={() => go(i - 1)}
            aria-label={t("წინა")}
            className="absolute -left-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center bg-white/90 shadow-[0_1px_6px_rgba(0,0,0,0.15)] lg:flex"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            onClick={() => go(i + 1)}
            aria-label={t("შემდეგი")}
            className="absolute -right-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center bg-white/90 shadow-[0_1px_6px_rgba(0,0,0,0.15)] lg:flex"
          >
            <ChevronRight size={20} />
          </button>
        </div>

        <div className="mt-6 flex justify-center gap-2">
          {products.slice(0, 8).map((x, idx) => (
            <button
              key={t(x.id)}
              onClick={() => go(idx)}
              aria-label={`${t("პროდუქტი")} ${idx + 1}`}
              aria-current={idx === i}
              className={`relative before:absolute before:-inset-[10px] before:content-[''] h-[7px] w-[7px] rounded-full transition-colors ${
                idx === i ? "bg-black" : "bg-black/25"
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
