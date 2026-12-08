"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useT } from "@/lib/LocaleProvider";
import Image from "next/image";
import { useState } from "react";
import { CATEGORY_PROMO, menuGroupsFor } from "@/data/catalog";
import { useCategoryTree } from "@/lib/CatalogueProvider";
import { useCatalogueCounts } from "@/lib/CatalogueProvider";
import { ChevronRight } from "@/components/ui/Icons";
import { FurnitureIcon } from "@/components/ui/FurnitureIcon";

const CATEGORY_ICON: Record<string, string> = {
  soft: "sofa3", dining: "table", bedroom: "bed", youth: "desk",
  extra: "coffeetable", mattress: "base", textile: "pouf",
  rugs: "bench", lighting: "floorlamp", accessories: "mirror",
};

const SUB_ICON: Record<string, string> = {
  "sofa-2": "sofa2", "sofa-3": "sofa3", "sofa-sets": "sofa3", "corner-sofas": "corner",
  "sofa-beds": "sofabed", armchairs: "armchair", poufs: "pouf", "tv-chairs": "tvchair",
  "dining-sets": "table", tables: "table", "tables-ext": "tableext",
  "chairs-wood": "chairwood", "chairs-metal": "chairmetal", consoles: "console",
  "tv-units": "tvunit", "tv-stands": "tvstand", mirrors: "mirror",
  "bedroom-sets": "bed", beds: "bedbase", wardrobes: "wardrobe4", dressers: "dresser4",
  nightstands: "nightstand2", vanities: "vanity",
  "coffee-tables": "coffeetable", "side-tables": "sidetable", "nested-tables": "nestedtable",
  bookcases: "bookcase", "kitchen-tables": "table", "kitchen-chairs": "chairmetal",
  "youth-sets": "bed", "youth-beds": "bedbase", desks: "desk", "desk-chairs": "officechair",
  chandeliers: "chandelier", "floor-lamps": "floorlamp", "table-lamps": "tablelamp",
};

/**
 * Category mega menu — reproduces `.main-nav__menu` on the reference: the
 * category's groups laid out in balanced columns with a pictogram beside each
 * leaf, and the promo artwork pinned right.
 */
export function CategoryMegaMenu({
  category,
  onNavigate,
}: {
  category: string;
  onNavigate?: () => void;
}) {
  const t = useT();
  const counts = useCatalogueCounts();
  const tree = useCategoryTree();
  const cat = tree.find((c) => c.slug === category);
  const groups = menuGroupsFor(cat);
  const promo = CATEGORY_PROMO[category];
  if (!cat) return null;

  return (
    <MenuShell>
      <div
        className="flex-1"
        style={{ columnCount: Math.min(groups.length, 4), columnGap: "36px" }}
      >
        {groups.map((g) => (
          <div key={t(g.title)} className="mb-9 break-inside-avoid">
            <p className="mb-4 text-[11px] font-semibold uppercase leading-5 tracking-[0.02em]">
              {t(g.title)}
            </p>
            <ul className="space-y-[9px]">
              {g.items.map((s) => (
                <li key={s.slug}>
                  <Link
                    href={`/products/${cat.slug}/${s.slug}`}
                    onClick={onNavigate}
                    className="group flex items-center gap-2 text-[12px] font-light leading-4 transition-colors hover:text-enza-blue-deep"
                  >
                    <span className="flex w-7 shrink-0 justify-center text-black/55 group-hover:text-enza-blue-deep">
                      <FurnitureIcon name={SUB_ICON[s.slug]} />
                    </span>
                    <span>{t(s.label)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="break-inside-avoid">
          <Link
            href={`/products/${cat.slug}`}
            onClick={onNavigate}
            className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.04em] hover:text-enza-blue-deep"
          >
            {t("ყველას ნახვა")}
            <ChevronRight size={13} />
          </Link>
        </div>
      </div>

      {promo && (
        <Link
          href={`/products/${cat.slug}`}
          onClick={onNavigate}
          className="hidden w-[268px] shrink-0 xl:block"
        >
          <Image
            src={promo.image}
            alt={t(promo.alt)}
            width={268}
            height={268}
            unoptimized
            className="h-auto w-full object-cover"
          />
        </Link>
      )}
    </MenuShell>
  );
}

/**
 * All-categories panel behind the `პროდუქცია` entry: categories on the left,
 * the hovered one's subcategories in the middle.
 */
export function MasterMegaMenu({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT();
  const counts = useCatalogueCounts();
  const tree = useCategoryTree();
  const [active, setActive] = useState<string | null>(null);
  // the first category is the default, but which one that IS can change now,
  // so it is resolved on render instead of frozen into useState
  const cat = tree.find((c) => c.slug === active) ?? tree[0];
  const groups = menuGroupsFor(cat);

  return (
    <MenuShell>
      <div className="w-[250px] shrink-0 border-r border-line pr-6">
        <Link
          href="/products"
          onClick={onNavigate}
          className="mb-3 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.05em] hover:text-enza-blue-deep"
        >
          {t("ყველა პროდუქტი")}
          <span className="font-light text-black/55">{counts.total}</span>
        </Link>
        <ul>
          {tree.map((c) => (
            <li key={c.slug}>
              <Link
                href={`/products/${c.slug}`}
                onMouseEnter={() => setActive(c.slug)}
                onFocus={() => setActive(c.slug)}
                onClick={onNavigate}
                className={`group flex items-center gap-2 py-[7px] text-[12px] transition-colors ${
                  c.slug === active ? "font-medium text-enza-blue-deep" : "font-light hover:text-black"
                }`}
              >
                <span className="flex w-7 shrink-0 justify-center text-black/55 group-hover:text-enza-blue-deep">
                  <FurnitureIcon name={CATEGORY_ICON[c.slug]} />
                </span>
                <span className="flex-1">{t(c.label)}</span>
                <span className="text-[11px] font-light text-black/55">
                  {counts.category[c.slug] ?? 0}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex-1" style={{ columnCount: Math.min(groups.length, 3), columnGap: "36px" }}>
        {groups.map((g) => (
          <div key={t(g.title)} className="mb-8 break-inside-avoid">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.02em]">{t(g.title)}</p>
            <ul className="space-y-[8px]">
              {g.items.map((s) => (
                <li key={s.slug}>
                  <Link
                    href={`/products/${cat.slug}/${s.slug}`}
                    onClick={onNavigate}
                    className="flex items-baseline justify-between gap-2 text-[12px] font-light hover:text-enza-blue-deep"
                  >
                    <span>{t(s.label)}</span>
                    <span className="text-[11px] text-black/55">
                      {counts.sub[`${cat.slug}/${s.slug}`] ?? 0}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </MenuShell>
  );
}

function MenuShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="eh-slide-down border-t border-enza-blue-soft bg-white pb-14 shadow-[0_18px_28px_-24px_rgba(0,0,0,0.35)]">
      <div className="eh-container flex gap-10 pt-9">{children}</div>
    </div>
  );
}
