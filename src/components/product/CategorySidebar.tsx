"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useT } from "@/lib/LocaleProvider";
import { useState } from "react";

import { useCatalogueCounts, useCategoryTree } from "@/lib/CatalogueProvider";
import { ChevronDown } from "@/components/ui/Icons";

/**
 * Hierarchical category navigation for the master products page.
 * Expands/collapses per category, marks the active branch, shows counts, and
 * on mobile is rendered inside the filter drawer instead of the page.
 */
export function CategorySidebar({
  category,
  sub,
  onNavigate,
}: {
  category?: string;
  sub?: string;
  onNavigate?: () => void;
}) {
  const t = useT();
  const counts = useCatalogueCounts();
  const tree = useCategoryTree();
  const [open, setOpen] = useState<string[]>(category ? [category] : []);
  const toggle = (slug: string) =>
    setOpen((o) => (o.includes(slug) ? o.filter((s) => s !== slug) : [...o, slug]));

  return (
    <nav aria-label={t("კატეგორიები")}>
      <Link
        href="/products"
        onClick={onNavigate}
        aria-current={!category ? "page" : undefined}
        className={`flex items-center justify-between border-b border-line py-3 text-[13px] uppercase tracking-[0.03em] transition-colors ${
          !category ? "font-semibold text-enza-blue-deep" : "font-medium hover:text-enza-blue-deep"
        }`}
      >
        {t("ყველა პროდუქტი")}
        <span className="text-[11px] font-light text-black/55">{counts.total}</span>
      </Link>

      <ul>
        {tree.map((c) => {
          const isOpen = open.includes(c.slug);
          const isActive = category === c.slug;
          return (
            <li key={c.slug} className="border-b border-line">
              <div className="flex items-center">
                <Link
                  href={`/products/${c.slug}`}
                  onClick={onNavigate}
                  aria-current={isActive && !sub ? "page" : undefined}
                  className={`flex-1 py-3 text-[13px] transition-colors ${
                    isActive ? "font-semibold text-enza-blue-deep" : "font-light hover:text-black"
                  }`}
                >
                  {t(c.label)}
                </Link>
                <span className="mr-1 text-[11px] font-light text-black/55">
                  {counts.category[c.slug] ?? 0}
                </span>
                <button
                  onClick={() => toggle(c.slug)}
                  aria-expanded={isOpen}
                  aria-label={`${t(c.label)} — ${t("ქვეკატეგორიები")}`}
                  className="flex h-8 w-8 items-center justify-center text-black/55 hover:text-black"
                >
                  <ChevronDown
                    size={16}
                    className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                  />
                </button>
              </div>

              <div
                className="grid transition-[grid-template-rows] duration-200 ease-out"
                style={{ gridTemplateRows: isOpen ? "1fr" : "0fr" }}
              >
                <ul className="overflow-hidden">
                  {c.subcategories.map((s) => {
                    const active = isActive && sub === s.slug;
                    return (
                      <li key={s.slug}>
                        <Link
                          href={`/products/${c.slug}/${s.slug}`}
                          onClick={onNavigate}
                          aria-current={active ? "page" : undefined}
                          className={`flex items-center justify-between border-l-2 py-[7px] pl-4 pr-1 text-[12px] transition-colors ${
                            active
                              ? "border-enza-blue font-medium text-enza-blue-deep"
                              : "border-transparent font-light text-black/70 hover:border-line-strong hover:text-black"
                          }`}
                        >
                          <span>{t(s.label)}</span>
                          <span className="text-[11px] text-black/55">
                            {counts.sub[`${c.slug}/${s.slug}`] ?? 0}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                  <li className="h-2" />
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
