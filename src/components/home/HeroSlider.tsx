"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useCategoryTree } from "@/lib/CatalogueProvider";
import { safeCategoryHref } from "@/lib/category-links";
import { useT } from "@/lib/LocaleProvider";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  HERO_FOOTNOTE, HERO_INTERVAL, HERO_SLIDES,
  type HeroMobileCta, type HeroMobileRegion, type HeroPanel, type HeroSlide,
} from "@/data/hero";
import { ChevronDown, ChevronLeft, ChevronRight } from "@/components/ui/Icons";
import { isReplaced, mediaUrl } from "@/lib/media";

/**
 * Hero slider — the reference's own artwork, 1278×600, `object-fit: fill`,
 * 10s autoplay, chevrons over the rail and a dot rail inside the frame.
 *
 * Each slide's Turkish campaign lockup is baked into the image, so a Georgian
 * panel is laid over exactly the region that lockup occupies (see
 * `src/data/hero.ts`), tinted to the artwork's own backdrop.
 */
export function HeroSlider() {
  const t = useT();
  const [i, setI] = useState(0);
  /**
   * The destination, checked against the shop that exists. An editorial slide
   * cannot simply vanish, so a category deleted in the panel sends the
   * visitor to the whole shop instead of to a 404 — see `lib/category-links`.
   */
  const tree = useCategoryTree();
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);
  const n = HERO_SLIDES.length;

  const go = useCallback((next: number) => setI(((next % n) + n) % n), [n]);

  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => go(i + 1), HERO_INTERVAL);
    return () => clearTimeout(t);
  }, [i, paused, go]);

  return (
    /* the reference section is 629: a 1278x600 frame, a 20px gap and a 10px
       footnote row, with 30px/20px margins outside the box */
    <section aria-label={t("მთავარი კამპანიები")} className="mb-5 mt-3 sm:mt-[30px]">
      {/* the reference's mobile frame is 334 wide at a 390 viewport */}
      <div className="eh-container max-sm:px-7">
        <div
          className="relative overflow-hidden"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            if (Math.abs(dx) > 45) go(i + (dx < 0 ? 1 : -1));
            touchX.current = null;
          }}
        >
          {/* square frame on mobile, 1278x600 from sm — the reference's own
              two artwork sizes, each in its own frame */}
          <div className="relative aspect-square w-full sm:aspect-[1278/600]">
            {HERO_SLIDES.map((s, idx) => {
              /**
               * Owner's decision, 2026-11-14: the slides carry no overlay.
               *
               * It is conditional because the overlay is not decoration — the
               * Turkish lockup, its lira prices and a Turkish bank's
               * instalment offer are baked into the published photograph, and
               * the Georgian panel is what covers them. Removing it from the
               * original artwork would not clean the slide; it would put
               * „89.990 TL" and „9 TAKSİT" on the front page.
               *
               * So each file decides for itself: upload your own photograph
               * for a slide in the admin and that slide is drawn clean, with
               * nothing over it. Desktop and phone are judged separately
               * because they are two different files.
               */
              const ownDesktop = isReplaced(`home.hero.${t(s.id)}.desktop`);
              const ownMobile = isReplaced(`home.hero.${t(s.id)}.mobile`);
              return (
              <Link
                key={t(s.id)}
                href={safeCategoryHref(s.href, tree)}
                aria-label={t(s.name)}
                aria-hidden={idx !== i}
                tabIndex={idx === i ? 0 : -1}
                className={`absolute inset-0 transition-opacity duration-700 ${
                  idx === i ? "z-10 opacity-100" : "pointer-events-none opacity-0"
                }`}
              >
                {/* Each slide is two files and both are replaceable from the
                    admin (owner's request, 2026-11-14). `|| s.desktop` keeps
                    the published artwork whenever nothing was uploaded, so the
                    page serves exactly what it serves today until somebody
                    changes it. */}
                <picture>
                  <source
                    media="(min-width: 640px)"
                    srcSet={mediaUrl(`home.hero.${t(s.id)}.desktop`) || s.desktop}
                  />
                  <img
                    src={mediaUrl(`home.hero.${t(s.id)}.mobile`) || s.mobile}
                    alt={t(s.name)}
                    width={1278}
                    height={600}
                    loading={idx === 0 ? "eager" : "lazy"}
                    fetchPriority={idx === 0 ? "high" : undefined}
                    className="h-full w-full object-fill"
                  />
                </picture>

                {/* desktop: side column over the Turkish lockup */}
                {!ownDesktop && s.panels.map((p, pi) => (
                  <Panel key={pi} panel={p} />
                ))}
                {/* square crop: a panel over each baked-in Turkish lockup */}
                {!ownMobile && s.mobileRegions.map((r, ri) => (
                  <MobileRegion key={ri} slide={s} region={r} hasBottomCta={!!s.mobileCta} />
                ))}
                {!ownMobile && s.mobileCta && (
                  <MobileCta cta={s.mobileCta} label={s.panels[0].cta} />
                )}
              </Link>
              );
            })}
          </div>

          <button
            onClick={() => go(i - 1)}
            aria-label={t("წინა სლაიდი")}
            className="absolute left-2 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center bg-white/80 text-black transition-colors hover:bg-white sm:flex"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={() => go(i + 1)}
            aria-label={t("შემდეგი სლაიდი")}
            className="absolute right-2 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center bg-white/80 text-black transition-colors hover:bg-white sm:flex"
          >
            <ChevronRight size={22} />
          </button>

          <div className="absolute inset-x-0 bottom-4 z-20 hidden justify-center gap-[7px] sm:flex">
            {HERO_SLIDES.map((s, idx) => (
              <button
                key={t(s.id)}
                onClick={() => go(idx)}
                aria-label={`${t("სლაიდი")} ${idx + 1}: ${t(s.name)}`}
                aria-current={idx === i}
                className={`relative before:absolute before:-inset-[10px] before:content-[''] h-[7px] w-[7px] rounded-full transition-colors ${
                  idx === i ? "bg-white" : "bg-white/50"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-center gap-[7px] py-[10px] sm:hidden">
          {HERO_SLIDES.map((s, idx) => (
            <button
              key={t(s.id)}
              onClick={() => go(idx)}
              aria-label={`${t("სლაიდი")} ${idx + 1}`}
              aria-current={idx === i}
              className={`relative before:absolute before:-inset-[10px] before:content-[''] h-[7px] w-[7px] rounded-full transition-colors ${
                idx === i ? "bg-black" : "bg-black/25"
              }`}
            />
          ))}
        </div>

        <div className="flex flex-col items-center gap-1 pb-1 text-center sm:mt-5 sm:flex-row sm:justify-between sm:py-0 sm:text-left">
          <p className="text-[11px] font-light leading-4 text-black/60 sm:leading-[10px]">
            {t(HERO_FOOTNOTE.text)}
          </p>
          <button
            onClick={() => window.scrollTo({ top: window.innerHeight * 0.9, behavior: "smooth" })}
            className="flex items-center gap-1 text-[12px] font-light leading-4 text-black/80 hover:text-black sm:text-[11px] sm:leading-[10px]"
          >
            {t(HERO_FOOTNOTE.cta)}
            <ChevronDown size={12} />
          </button>
        </div>
      </div>
    </section>
  );
}

/** rgba() form of a #rrggbb colour, for the panel's fade-in edge. */
function hexA(hex: string, alpha: number) {
  const v = hex.replace("#", "");
  const n = parseInt(v.length === 3 ? v.replace(/./g, (c) => c + c) : v, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Georgian campaign lockup, sized and placed over the Turkish one. */
function Panel({ panel }: { panel: HeroPanel }) {
  const t = useT();
  const ink = panel.dark ? "text-white" : "text-ink";
  const rule = panel.dark ? "bg-white/45" : "bg-black/30";

  return (
    <span
      className={`absolute inset-y-0 z-10 hidden flex-col items-center justify-center gap-[6px] px-3 text-center sm:flex ${ink} ${
        panel.side === "right" ? "right-0" : "left-0"
      }`}
      style={{
        width: `${panel.width + 6}%`,
        // the reference lockup sits on a soft field rather than a hard block,
        // so the inner edge fades into the photograph
        backgroundImage: `linear-gradient(${
          panel.side === "right" ? "90deg" : "270deg"
        }, ${hexA(panel.bg, 0)} 0%, ${hexA(panel.bg, 0.86)} 14%, ${panel.bg} 26%, ${panel.bg} 100%)`,
      }}
    >
      {panel.campaign && (
        <>
          <span className="text-[9px] font-light uppercase tracking-[0.24em] sm:text-[11px]">
            {t("ქალაქში")}
          </span>
          <span className="text-[13px] font-bold uppercase tracking-[0.06em] sm:text-[19px]">
            {t("ენზას ეფექტი")}
          </span>
          <span className={`my-[6px] block h-px w-10 ${rule}`} />
        </>
      )}

      {panel.line && (
        <span className="max-w-[92%] text-[8px] font-light leading-[1.35] sm:text-[11px]">
          {t(panel.line)}
        </span>
      )}

      {panel.value && (
        <span className="flex items-baseline justify-center gap-[2px] leading-none">
          <span
            className={`font-light ${
              panel.value.length > 6 ? "text-[16px] sm:text-[26px]" : "text-[26px] sm:text-[48px]"
            }`}
          >
            {t(panel.value)}
          </span>
          {panel.valueUnit && (
            <span className="text-[10px] font-light sm:text-[15px]">{panel.valueUnit}</span>
          )}
        </span>
      )}

      {panel.suffix && (
        <span className="max-w-[92%] text-[7px] font-light leading-[1.35] opacity-85 sm:text-[10px]">
          {t(panel.suffix)}
        </span>
      )}

      {panel.note && (
        <span
          className={`mt-[4px] px-2 py-[2px] text-[7px] font-light sm:text-[9px] ${
            panel.dark ? "bg-white/15" : "bg-black/10"
          }`}
        >
          {t(panel.note)}
        </span>
      )}

      <span className="mt-[8px] bg-[#e2231a] px-3 py-[3px] text-[8px] font-semibold uppercase tracking-[0.08em] text-white sm:text-[10px]">
        {t(panel.cta)}
      </span>
    </span>
  );
}

/**
 * Georgian lockup for one region of the square mobile artwork. The box is the
 * area the Turkish lockup occupies on that published square, so the panel sits
 * exactly on top of it; the fill is the backdrop sampled from the same area,
 * with a soft edge on the side that meets the photograph.
 */
function MobileRegion({
  slide,
  region,
  hasBottomCta,
}: {
  slide: HeroSlide;
  region: HeroMobileRegion;
  hasBottomCta: boolean;
}) {
  const t = useT();
  const p = slide.panels[region.panel] ?? slide.panels[0];
  const [x0, y0, x1, y1] = region.box;
  const ink = region.dark ? "text-white" : "text-ink";
  const rule = region.dark ? "bg-white/45" : "bg-black/30";
  const band = y1 - y0 < 0.45;

  const showCampaign = p.campaign && region.part !== "offer";
  const showOffer = region.part !== "campaign";

  return (
    <span
      className={`absolute z-10 flex flex-col items-center justify-center gap-[3px] px-3 text-center sm:hidden ${ink}`}
      style={{
        left: `${x0 * 100}%`,
        top: `${y0 * 100}%`,
        width: `${(x1 - x0) * 100}%`,
        height: `${(y1 - y0) * 100}%`,
        // solid over the lockup, with a short fade only on the trailing edge so
        // the panel meets the photograph without leaving Turkish type showing
        backgroundImage: `linear-gradient(${band ? "180deg" : "90deg"}, ${region.bg} 0%, ${region.bg} 88%, ${hexA(
          region.bg,
          0,
        )} 100%)`,
      }}
    >
      {showCampaign && (
        <>
          <span className="text-[9px] font-light uppercase tracking-[0.22em]">{t("ქალაქში")}</span>
          <span className="text-[14px] font-bold uppercase tracking-[0.04em]">{t("ენზას ეფექტი")}</span>
          {!band && <span className={`my-1 block h-px w-8 ${rule}`} />}
        </>
      )}

      {showOffer && (
        <>
          {p.line && <span className="text-[9px] font-light leading-tight">{t(p.line)}</span>}
          {p.value && (
            <span className="flex items-baseline gap-[2px] leading-none">
              <span className={p.value.length > 6 ? "text-[17px] font-light" : "text-[26px] font-light"}>
                {t(p.value)}
              </span>
              {p.valueUnit && <span className="text-[11px] font-light">{p.valueUnit}</span>}
            </span>
          )}
          {p.suffix && (
            <span className="text-[8px] font-light leading-tight opacity-85">{t(p.suffix)}</span>
          )}
          {/* the call to action moves to the artwork's own pill when it has one */}
          {!hasBottomCta && (
            <span className="mt-1 bg-[#e2231a] px-[10px] py-[2px] text-[8px] font-semibold uppercase tracking-[0.08em] text-white">
              {t(p.cta)}
            </span>
          )}
        </>
      )}
    </span>
  );
}

/**
 * Georgian call to action drawn over the artwork's own "İNCELE" pill. The pill
 * is a filled shape, so redrawing it at the same box in the same colour
 * replaces the Turkish label outright and leaves the photograph untouched.
 */
function MobileCta({ cta, label }: { cta: HeroMobileCta; label: string }) {
  const t = useT();
  const [x0, y0, x1, y1] = cta.box;
  return (
    <span
      className={`absolute z-20 flex items-center justify-center rounded-full text-[8px] font-semibold uppercase tracking-[0.12em] sm:hidden ${
        cta.dark ? "text-white" : "text-ink"
      }`}
      style={{
        left: `${x0 * 100}%`,
        top: `${y0 * 100}%`,
        width: `${(x1 - x0) * 100}%`,
        height: `${(y1 - y0) * 100}%`,
        backgroundColor: cta.fill,
      }}
    >
      {t(label)}
    </span>
  );
}
