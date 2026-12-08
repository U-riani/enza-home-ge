"use client";

import Image from "next/image";
import { useT } from "@/lib/LocaleProvider";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/ui/Icons";

/** Main image with arrows plus a thumbnail rail, as on the reference PDP. */
export function ProductGallery({ images, alt }: { images: string[]; alt: string }) {
  const t = useT();
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(false);


  const go = (d: number) => setI((n) => (n + d + images.length) % images.length);

  return (
    // min-w-0 so the thumbnail rail scrolls instead of widening the grid column
    <div className="min-w-0">
      <div className="relative overflow-hidden bg-surface">
        <button
          type="button"
          onClick={() => setZoom((z) => !z)}
          aria-label={zoom ? t("დაპატარავება") : t("გადიდება")}
          className="block w-full"
        >
          <div className="relative aspect-[1684/950] w-full">
            {/* a product with no photo shows the surface colour, never another
                product's picture */}
            {images[i] && (
            <Image
              src={images[i]}
              alt={`${alt} — ${t("ფოტო")} ${i + 1}`}
              fill
              sizes="(max-width: 1024px) 100vw, 60vw"
              priority
              className={`object-cover transition-transform duration-500 ${zoom ? "scale-150 cursor-zoom-out" : "cursor-zoom-in"}`}
            />
            )}
          </div>
        </button>

        {images.length > 1 && (
          <>
            <button
              onClick={() => go(-1)}
              aria-label={t("წინა ფოტო")}
              className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center bg-white/85 hover:bg-white"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              onClick={() => go(1)}
              aria-label={t("შემდეგი ფოტო")}
              className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center bg-white/85 hover:bg-white"
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>

      {images.length > 1 && (
        <div className="eh-scrollbar-none mt-3 flex gap-2 overflow-x-auto">
          {images.map((src, idx) => (
            <button
              key={src}
              onClick={() => setI(idx)}
              aria-label={`${t("ფოტო")} ${idx + 1}`}
              aria-current={idx === i}
              className={`w-[92px] shrink-0 border-2 transition-colors ${
                idx === i ? "border-black" : "border-transparent hover:border-line-strong"
              }`}
            >
              <Image
                src={src}
                alt=""
                width={92}
                height={62}
                className="h-[62px] w-[92px] bg-surface object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
