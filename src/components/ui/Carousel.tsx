"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { ChevronLeft, ChevronRight } from "./Icons";

/**
 * Scroll-snap carousel with the reference's control language: chevrons sitting
 * over the rail on desktop, native swipe on touch, optional dot pagination.
 */
export function Carousel({
  children,
  perView = 4,
  gap = 12,
  showDots = false,
  className = "",
  controls = "over",
  ariaLabel,
}: {
  children: React.ReactNode[];
  perView?: number;
  gap?: number;
  showDots?: boolean;
  className?: string;
  controls?: "over" | "outside" | "none";
  ariaLabel?: string;
}) {
  const t = useT();
  const rail = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const sync = useCallback(() => {
    const el = rail.current;
    if (!el) return;
    const child = el.firstElementChild as HTMLElement | null;
    const step = child ? child.offsetWidth + gap : 1;
    setIndex(Math.round(el.scrollLeft / step));
    setAtStart(el.scrollLeft <= 4);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  }, [gap]);

  useEffect(() => {
    sync();
    const el = rail.current;
    if (!el) return;
    el.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      el.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [sync]);

  const move = (dir: -1 | 1) => {
    const el = rail.current;
    if (!el) return;
    const child = el.firstElementChild as HTMLElement | null;
    const step = child ? child.offsetWidth + gap : el.clientWidth;
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  const goTo = (i: number) => {
    const el = rail.current;
    if (!el) return;
    const child = el.firstElementChild as HTMLElement | null;
    const step = child ? child.offsetWidth + gap : el.clientWidth;
    el.scrollTo({ left: i * step, behavior: "smooth" });
  };

  const arrow =
    controls === "over"
      ? "absolute top-1/2 z-20 -translate-y-1/2 bg-white/90 shadow-[0_1px_6px_rgba(0,0,0,0.15)]"
      : "relative";

  return (
    <div className={`relative ${className}`}>
      {controls !== "none" && (
        <>
          <button
            type="button"
            aria-label={t("წინა")}
            onClick={() => move(-1)}
            disabled={atStart}
            className={`${arrow} left-0 hidden h-10 w-10 items-center justify-center transition-opacity disabled:pointer-events-none disabled:opacity-0 lg:flex`}
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            aria-label={t("შემდეგი")}
            onClick={() => move(1)}
            disabled={atEnd}
            className={`${arrow} right-0 hidden h-10 w-10 items-center justify-center transition-opacity disabled:pointer-events-none disabled:opacity-0 lg:flex`}
          >
            <ChevronRight size={20} />
          </button>
        </>
      )}

      <div
        ref={rail}
        role="region"
        aria-label={ariaLabel}
        className="eh-scrollbar-none flex snap-x snap-mandatory overflow-x-auto scroll-smooth"
        style={{ gap }}
      >
        {children.map((child, i) => (
          <div
            key={i}
            className="shrink-0 snap-start"
            style={{ width: `calc((100% - ${(perView - 1) * gap}px) / ${perView})` }}
          >
            {child}
          </div>
        ))}
      </div>

      {showDots && children.length > 1 && (
        <div className="mt-4 flex justify-center gap-2">
          {children.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`${t("სლაიდი")} ${i + 1}`}
              aria-current={i === index}
              onClick={() => goTo(i)}
              /* The dot stays 7px, as the reference draws it; the TOUCH area
                 does not. A 7×7 button is a quarter of the smallest target a
                 thumb can reliably hit, and the home page carries twelve of
                 them side by side. `before:-inset-[10px]` lays an invisible
                 27×27 box over each one without moving anything. */
              className={`relative before:absolute before:-inset-[10px] before:content-[''] h-[7px] w-[7px] rounded-full transition-colors ${
                i === index ? "bg-black" : "bg-black/25"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Responsive wrapper: different `perView` per breakpoint. */
export function ResponsiveCarousel({
  children,
  base = 2,
  md = 3,
  lg = 4,
  ...rest
}: {
  children: React.ReactNode[];
  base?: number;
  md?: number;
  lg?: number;
  gap?: number;
  showDots?: boolean;
  className?: string;
  controls?: "over" | "outside" | "none";
  ariaLabel?: string;
}) {
  const [perView, setPerView] = useState(lg);

  useEffect(() => {
    const calc = () => {
      const w = window.innerWidth;
      setPerView(w < 640 ? base : w < 1024 ? md : lg);
    };
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, [base, md, lg]);

  return (
    <Carousel perView={perView} {...rest}>
      {children}
    </Carousel>
  );
}
