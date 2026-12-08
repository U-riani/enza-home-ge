"use client";

import { useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { productImage } from "@/data/product-shape";

/**
 * Product video. Rendered only when the product actually has `videoUrl`;
 * the iframe is mounted on click so a page with many products never pulls
 * a player it does not need.
 */
export function ProductVideo({ src, poster, title }: { src: string; poster?: string; title: string }) {
  const t = useT();
  const [playing, setPlaying] = useState(false);
  const embed = src.includes("?") ? `${src}&autoplay=1` : `${src}?autoplay=1`;

  return (
    <section className="border-t border-line py-10 lg:py-14" aria-label={t("პროდუქტის ვიდეო")}>
      <div className="eh-container">
        <h2 className="eh-display mb-5 text-[21px] leading-7 lg:text-[26px]">{t("ვიდეო")}</h2>
        <div className="relative aspect-video w-full overflow-hidden bg-ink">
          {playing ? (
            <iframe
              src={embed}
              title={`${title} — ${t("ვიდეო")}`}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              loading="lazy"
              className="absolute inset-0 h-full w-full"
            />
          ) : (
            <button
              onClick={() => setPlaying(true)}
              aria-label={`${title} — ${t("ვიდეოს ჩართვა")}`}
              className="group absolute inset-0 h-full w-full"
            >
              {poster && (
                <img
                  src={productImage(poster, "card")}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover opacity-80 transition-opacity group-hover:opacity-70"
                />
              )}
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/90 transition-transform group-hover:scale-105">
                  <svg width="20" height="24" viewBox="0 0 20 24" aria-hidden>
                    <path d="M0 0l20 12L0 24z" fill="#0f171f" />
                  </svg>
                </span>
              </span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
