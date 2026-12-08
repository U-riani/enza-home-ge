"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useT } from "@/lib/LocaleProvider";
import { useState } from "react";
import { IN_WORLD, IN_WORLD_MAP, worldPoint } from "@/data/home";

/**
 * `home-in-world` — „ენზა მსოფლიოში".
 *
 * 🔴 WHY THIS NO LONGER USES AN IMAGE. The reference's backdrop was an SVG on
 * `be3232fe.cdn.akinoncloud.com`, and that host stopped resolving entirely
 * (NXDOMAIN) — the file is gone from the brand's own site too, so there is
 * nothing to re-point at. Eighteen country buttons were left hanging on blank
 * white, and because the `img` carried `alt=""` and `aria-hidden` the browser
 * drew no broken-image icon and no test noticed: the section simply looked
 * like a layout bug.
 *
 * The replacement owes nothing to a third party. The markers are plotted from
 * each country's real coordinates through `worldPoint()`, over a graticule
 * drawn here, so the picture is true without tracing anyone's artwork and
 * cannot break again when someone else's CDN changes.
 *
 * 🔴 WHY THE MARKERS ARE NOT THE BUTTONS. Albania and Macedonia are 1.5° of
 * longitude apart — about five pixels at this size. Hit areas that small are
 * unusable with a finger and overlap each other, so the markers are a picture
 * and the names below are the controls. Pointing at a name lights its marker,
 * which is what the map is for.
 */
export function InWorld() {
  const t = useT();
  const [active, setActive] = useState(IN_WORLD.defaultIndex);
  const country = IN_WORLD.countries[active];
  const here = worldPoint(country);

  return (
    <section aria-label={t(IN_WORLD.title)}>
      <div className="flex flex-col px-[22px] py-10 lg:flex-row lg:justify-evenly">
        <div className="flex flex-col lg:h-[600px] lg:w-[405px]">
          <div className="flex flex-col items-center text-center lg:pt-4">
            <h2 className="eh-display pb-5 text-[15px] font-extralight leading-7 lg:pb-9 lg:text-[21px] lg:leading-6">
              {t(IN_WORLD.title)}
            </h2>
            <p className="max-w-[246px] pb-[29px] text-[12px] font-light leading-[19px] lg:max-w-[405px] lg:pb-[16.5px] lg:text-[14px]">
              {t(IN_WORLD.subtitle)}
            </p>
            <Link
              href={IN_WORLD.cta.href}
              className="eh-btn eh-btn--outlined !h-auto !w-[70.6px] !px-0 !py-2 !text-[9px] lg:!h-[45px] lg:!w-[188px] lg:!text-[14px]"
            >
              {t(IN_WORLD.cta.label)}
            </Link>
          </div>

          <div className="mt-8 flex flex-col lg:mt-auto">
            {/* the field: a graticule, and one marker per country */}
            <div
              className="relative w-full"
              style={{ aspectRatio: `${IN_WORLD_MAP.width} / ${IN_WORLD_MAP.height}` }}
            >
              <svg
                viewBox={`0 0 ${IN_WORLD_MAP.width} ${IN_WORLD_MAP.height}`}
                className="absolute inset-0 h-full w-full"
                aria-hidden
                focusable="false"
              >
                <defs>
                  {/* 10° graticule — reads as a globe without claiming to be a coastline */}
                  <pattern id="eh-grat" width="10" height="10" patternUnits="userSpaceOnUse">
                    <circle cx="5" cy="5" r="0.55" fill="currentColor" opacity="0.5" />
                  </pattern>
                </defs>
                <rect
                  width={IN_WORLD_MAP.width}
                  height={IN_WORLD_MAP.height}
                  fill="url(#eh-grat)"
                  /* readable-text-ok — the graticule is the ground the markers
                     sit on and names nothing; every country is in the list below,
                     and a darker grid would compete with the markers. */
                  className="text-black/40"
                />
              </svg>

              {IN_WORLD.countries.map((c, i) => {
                const p = worldPoint(c);
                const on = i === active;
                return (
                  <span
                    key={t(c.name)}
                    aria-hidden
                    className={`absolute block rounded-full transition-all duration-200 ${
                      on
                        ? "z-20 h-[12px] w-[12px] bg-black ring-[6px] ring-black/10"
                        : "z-10 h-[8px] w-[8px] bg-black/70"
                    }`}
                    style={{ left: `${p.x}%`, top: `${p.y}%`, transform: "translate(-50%,-50%)" }}
                  />
                );
              })}

              {/* the active country, named on the field itself */}
              <span
                aria-hidden
                className="absolute z-30 whitespace-nowrap text-[10px] font-bold leading-none lg:text-[11px]"
                style={{
                  left: `${here.x}%`,
                  top: `${here.y}%`,
                  transform: here.x > 60
                    ? "translate(calc(-100% - 12px), -50%)"
                    : "translate(12px, -50%)",
                }}
              >
                {t(country.name)}
              </span>
            </div>

            {/* the controls: every country, reachable by finger and keyboard */}
            <ul className="mt-5 flex flex-wrap justify-center gap-x-1 gap-y-1">
              {IN_WORLD.countries.map((c, i) => (
                <li key={t(c.name)}>
                  <button
                    type="button"
                    onClick={() => setActive(i)}
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    aria-pressed={i === active}
                    className={`min-h-[28px] px-2 py-1 text-[11px] leading-none transition-colors lg:text-[12px] ${
                      i === active
                        ? "font-bold text-black"
                        : "text-black/60 hover:text-black focus-visible:text-black"
                    }`}
                  >
                    {t(c.name)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 h-[300px] w-full overflow-hidden bg-surface lg:mt-0 lg:h-[600px] lg:w-[406px]">
          <img
            key={country.image}
            src={country.image}
            alt={`${t("ენზა ჰოუმის სალონი")} — ${t(country.name)}`}
            loading="lazy"
            className="eh-fade-in h-full w-full object-cover"
          />
        </div>
      </div>
    </section>
  );
}
