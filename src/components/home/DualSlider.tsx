"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useT } from "@/lib/LocaleProvider";
import { useRef } from "react";
import { DUAL_SLIDER } from "@/data/home";
import { mediaUrl } from "@/lib/media";
import { useCategoryTree } from "@/lib/CatalogueProvider";
import { isLiveCategoryHref } from "@/lib/category-links";
import { ChevronLeft, ChevronRight } from "@/components/ui/Icons";

/**
 * `home-dual-slider` — measured on the reference:
 *
 *   section 600px over a background image, wrapper flex with a 10px gutter
 *   left  405×448 white panel: 256×192 artwork ABOVE a centred 36px display title
 *   right 906px rail of 205px columns, each stacking two 176×208 tiles
 *   tile  152×96 picture over a centred 16px label
 */
export function DualSlider() {
  const t = useT();
  const rail = useRef<HTMLDivElement>(null);
  const { left, tiles } = DUAL_SLIDER;

  /**
   * Only the tiles whose category the shop still has.
   *
   * 🔴 Each tile is captioned with a category name — „ჟურნალის მაგიდები",
   * „TV მაგიდები" — and two of them pointed at categories deleted in the
   * panel (`extra/coffee-tables`, `dining/tv-stands`), so the home page
   * invited a visitor into a 404. A caption that names a category must not
   * lead anywhere else, so such a tile is dropped rather than redirected.
   *
   * 🔴 FILTERED, NEVER RE-INDEXED. `tileSlot` identifies a tile by its
   * position in the PUBLISHED list, and that number is the key an uploaded
   * replacement image is stored under; it keeps looking in `tiles`, so the
   * owner's „ფილა 3" is still tile 3 whatever is hidden before it.
   */
  const tree = useCategoryTree();
  const shown = tiles.filter((tile) => isLiveCategoryHref(tile.href, tree));

  // two tiles per column, as on the reference
  const columns: (typeof tiles)[] = [];
  for (let i = 0; i < shown.length; i += 2) columns.push(shown.slice(i, i + 2));

  /**
   * A tile's slot key is its position in the published order, so the admin row
   * „ფილა 3" is this tile and stays this tile. Looked up by identity rather
   * than by label: two tiles could be renamed to the same words, and the key
   * is what an uploaded file is stored under.
   */
  const tileSlot = (t: (typeof tiles)[number], which: "desktop" | "mobile") =>
    `home.dual.tile.${tiles.indexOf(t)}.${which}`;

  const move = (dir: -1 | 1) => {
    const el = rail.current;
    if (!el) return;
    const step = (el.firstElementChild as HTMLElement | null)?.offsetWidth ?? el.clientWidth;
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  return (
    <section
      aria-label={t(left.title)}
      className="bg-cover bg-center py-10 lg:py-[76px]"
      style={{
        backgroundImage: `url(${
          mediaUrl("home.dual.background") || DUAL_SLIDER.backgroundImage
        })`,
      }}
    >
      <div className="eh-container">
        <div className="flex flex-col gap-[10px] lg:h-[448px] lg:flex-row">
          {/* ---- left panel: artwork above a centred title ---- */}
          <Link
            href={left.href}
            className="group flex shrink-0 flex-col overflow-hidden bg-white lg:w-[405px]"
          >
            <picture>
              <source
                media="(min-width: 768px)"
                srcSet={mediaUrl("home.dual.left.desktop") || left.image}
              />
              <img
                src={mediaUrl("home.dual.left.mobile") || left.mobile}
                alt={t(left.title)}
                width={405}
                height={280}
                loading="lazy"
                className="h-[220px] w-full object-cover transition-transform duration-700 group-hover:scale-[1.03] lg:h-[280px]"
              />
            </picture>
            <div className="flex flex-1 flex-col items-center justify-center px-8 py-7 text-center">
              <h2 className="eh-display text-[27px] leading-9 lg:text-[36px] lg:leading-10">
                {t(left.title)}
              </h2>
              <span className="mt-4 block h-px w-12 bg-black/70" />
              <p className="mt-4 text-[14px] font-light text-black/70">{t(left.text)}</p>
            </div>
          </Link>

          {/* ---- right rail: 205px columns of two tiles each ---- */}
          <div className="relative min-w-0 flex-1">
            <div
              ref={rail}
              className="eh-scrollbar-none flex h-full snap-x snap-mandatory gap-0 overflow-x-auto scroll-smooth"
            >
              {columns.map((col, ci) => (
                <div
                  key={ci}
                  className="flex w-[50%] shrink-0 snap-start flex-col justify-between sm:w-[33.333%] lg:w-[205px]"
                >
                  {col.map((tile) => (
                    <Link
                      key={tile.href + tile.label}
                      href={tile.href}
                      className="group flex flex-col items-center bg-white/0 p-3 text-center"
                    >
                      <picture>
                        <source
                          media="(min-width: 768px)"
                          srcSet={mediaUrl(tileSlot(tile, "desktop")) || tile.image}
                        />
                        <img
                          src={mediaUrl(tileSlot(tile, "mobile")) || tile.mobile}
                          alt={t(tile.label)}
                          width={152}
                          height={96}
                          loading="lazy"
                          className="h-[96px] w-[152px] max-w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
                        />
                      </picture>
                      <span className="mt-3 text-[14px] font-light leading-5 text-black lg:text-[16px]">
                        {t(tile.label)}
                      </span>
                    </Link>
                  ))}
                </div>
              ))}
            </div>

            <button
              onClick={() => move(-1)}
              aria-label={t("წინა")}
              className="absolute left-0 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center bg-white/85 hover:bg-white lg:flex"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              onClick={() => move(1)}
              aria-label={t("შემდეგი")}
              className="absolute right-0 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center bg-white/85 hover:bg-white lg:flex"
            >
              <ChevronRight size={20} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
