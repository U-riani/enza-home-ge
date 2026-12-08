"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useCategoryTree } from "@/lib/CatalogueProvider";
import { safeCategoryHref } from "@/lib/category-links";
import { useT } from "@/lib/LocaleProvider";
import { mediaUrl } from "@/lib/media";
import Image from "next/image";
import { useState } from "react";
import type { SplitBanner as SplitBannerType } from "@/data/home";

/**
 * Half image / half copy editorial banner — `homepage-banner__container` on the
 * reference, including the optional pulsing hotspot that reveals a product card.
 */
export function SplitBanner({ banner }: { banner: SplitBannerType }) {
  const t = useT();
  const [pinOpen, setPinOpen] = useState(false);
  /**
   * The destination, checked against the shop that exists. An editorial slide
   * cannot simply vanish, so a category deleted in the panel sends the
   * visitor to the whole shop instead of to a 404 — see `lib/category-links`.
   */
  const tree = useCategoryTree();

  return (
    <section
      /* Desktop: 80px padding over the artwork — 660px for a 624x500 frame,
         583px for the emoticon banner whose image keeps its own 1600x1084
         ratio. Mobile: the reference stacks at padding 48px 0, content padding
         0 20px, a 350x280 image, a 16px/100 title and 12px/300 body at 16px
         leading. Those are its real mobile type sizes, not a reduction. */
      className="py-12 lg:py-20"
      style={banner.background ? { backgroundColor: banner.background } : undefined}
      aria-label={t(banner.title)}
    >
      <div className="eh-container max-lg:px-5">
        <div
          /* 624px columns with a 30px gutter reproduce the reference's 660px band */
          className={`grid items-center lg:grid-cols-2 lg:gap-[30px] ${
            banner.reverse ? "lg:[&>*:first-child]:order-2" : ""
          }`}
        >
          <div className="relative overflow-hidden">
            <Image
              /* the owner may have replaced this one; the registry falls
                 back to exactly this banner's own URL when they have not */
              src={mediaUrl(`home.banner.${t(banner.id)}`) || banner.image}
              alt={t(banner.imageAlt)}
              width={624}
              height={500}
              unoptimized
              /* the reference frames every mobile banner image at 350x280 and
                 only varies the ratio from lg upward */
              className="eh-banner-img w-full object-fill"
              style={{ "--ar": banner.imageAspect ?? "624 / 500" } as React.CSSProperties}
            />

            {banner.pin && (
              <>
                <button
                  onClick={() => setPinOpen((v) => !v)}
                  aria-label={t(banner.pin.label)}
                  aria-expanded={pinOpen}
                  /* the pin stays 16px; the thumb gets 36 — this one opens a
                     product card, so missing it costs a sale */
                  className="absolute z-20 -translate-x-1/2 -translate-y-1/2 before:absolute before:-inset-[10px] before:content-['']"
                  style={{ top: banner.pin.top, left: banner.pin.left }}
                >
                  <span className="relative flex h-[16px] w-[16px] items-center justify-center">
                    <span
                      className="absolute inset-0 rounded-full bg-white/80 ring-1 ring-black/25"
                      style={{ animation: "eh-ping-soft 2s cubic-bezier(0,0,0.2,1) infinite" }}
                    />
                    <span className="relative h-[12px] w-[12px] rounded-full bg-white shadow-[0_0_0_2px_rgba(0,0,0,0.35)]" />
                  </span>
                </button>
                {/* the label flips to the free side so it never escapes the frame */}
                <span
                  className={`pointer-events-none absolute z-10 hidden -translate-y-1/2 whitespace-nowrap bg-black/55 px-2 py-[2px] text-[11px] font-light text-white sm:block ${
                    parseFloat(banner.pin.left) > 55 ? "-translate-x-[calc(100%+14px)]" : "translate-x-4"
                  }`}
                  style={{ top: banner.pin.top, left: banner.pin.left }}
                >
                  {t(banner.pin.label)}
                </span>

                {pinOpen && (
                  <div className="eh-fade-in absolute left-1/2 top-1/2 z-30 w-[260px] -translate-x-1/2 -translate-y-1/2 bg-white p-5 shadow-[0_10px_30px_rgba(0,0,0,0.18)]">
                    <p className="text-[13px] font-semibold uppercase">{banner.pin.product.name}</p>
                    <p className="mt-1 text-[11px] font-light leading-4 text-black/60">
                      {banner.pin.product.desc}
                    </p>
                    {/* the hotspot used to carry a hard-coded figure that matched no
                        catalogue product and exceeded every real price. A price shown
                        to a customer must come from the pricing source, so it is not
                        shown here at all; the card links through to the product. */}
                    <Link
                      href={banner.pin.product.href}
                      className="eh-btn eh-btn--filled mt-3 w-full text-[11px]"
                    >
                      {t("კოლექციის ნახვა")}
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="px-0 pt-6 lg:px-16 lg:pt-0">
            <h2 className="eh-display text-[16px] leading-6 lg:text-[36px] lg:leading-10">
              {t(banner.title)}
            </h2>
            {banner.subtitle && (
              <p className="mt-2 text-[14px] font-light leading-5 lg:mt-3 lg:text-[24px]">
                {t(banner.subtitle)}
              </p>
            )}
            {banner.body?.map((p, i) => (
              <p
                key={i}
                className="mt-4 text-[12px] font-light leading-4 text-black/75 lg:text-[16px] lg:leading-6"
              >
                {t(p)}
              </p>
            ))}
            {banner.cta && (
              <Link
                href={safeCategoryHref(banner.cta.href, tree)}
                className="eh-btn eh-btn--outlined mt-5 max-lg:!px-7 max-lg:!py-[6px] max-lg:!text-[11px] lg:mt-7"
              >
                {t(banner.cta.label)}
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
