"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useState } from "react";
import { useDialog } from "@/lib/useDialog";
import { type Category } from "@/data/catalog";
import { INFO_NAV, SPECIAL_NAV, UTILITY_LINKS } from "@/data/navigation";
import { useT } from "@/lib/LocaleProvider";
import { useCatalogueCounts, useCategoryTree } from "@/lib/CatalogueProvider";
import { ChevronLeft, ChevronRight, CloseIcon } from "@/components/ui/Icons";

/** Full-screen drawer that drills category → subcategory, as below 1024px on the reference. */
export function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const counts = useCatalogueCounts();
  const tree = useCategoryTree();
  const [view, setView] = useState<"root" | "categories">("root");
  const [category, setCategory] = useState<Category | null>(null);

  const close = () => {
    onClose();
    setTimeout(() => {
      setView("root");
      setCategory(null);
    }, 250);
  };

  const panel = useDialog<HTMLDivElement>(open, onClose);

  if (!open) return null;

  const title = category ? category.label : view === "categories" ? t("პროდუქცია") : t("მენიუ");

  return (
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={t("მენიუ")}
      tabIndex={-1}
      className="fixed inset-0 z-[70] lg:hidden"
    >
      <button aria-label={t("მენიუს დახურვა")} className="absolute inset-0 bg-black/40" onClick={close} />
      <div className="eh-slide-down absolute inset-y-0 left-0 flex w-[88%] max-w-[400px] flex-col bg-white">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
          {view === "root" ? (
            <span className="text-[13px] font-semibold uppercase tracking-[0.05em]">{t("მენიუ")}</span>
          ) : (
            <button
              onClick={() => (category ? setCategory(null) : setView("root"))}
              className="flex items-center gap-2 text-[13px] font-semibold uppercase"
            >
              <ChevronLeft size={18} />
              {title}
            </button>
          )}
          <button onClick={close} aria-label={t("დახურვა")} className="p-2">
            <CloseIcon size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto overscroll-contain">
          {view === "root" && (
            <ul className="divide-y divide-line">
              <li>
                <button
                  onClick={() => setView("categories")}
                  className="flex w-full items-center justify-between px-4 py-4 text-left text-[13px] font-semibold uppercase tracking-[0.03em] text-enza-blue-deep"
                >
                  {t("პროდუქცია")}
                  <ChevronRight size={18} className="text-black/55" />
                </button>
              </li>
              {SPECIAL_NAV.map((n) => (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    onClick={close}
                    className={`block px-4 py-4 text-[13px] font-semibold uppercase tracking-[0.03em] ${
                      n.tone === "outlet" ? "text-outlet" : "text-enza-blue-deep"
                    }`}
                  >
                    {t(n.label)}
                  </Link>
                </li>
              ))}
              {INFO_NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href} onClick={close} className="block px-4 py-4 text-[13px] font-light">
                    {t(n.label)}
                  </Link>
                </li>
              ))}
              {UTILITY_LINKS.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    onClick={close}
                    className={`block px-4 py-4 text-[13px] font-light ${
                      l.highlight ? "font-semibold text-enza-blue-deep" : ""
                    }`}
                  >
                    {t(l.label)}
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {view === "categories" && !category && (
            <ul className="divide-y divide-line">
              <li>
                <Link
                  href="/products"
                  onClick={close}
                  className="flex items-center justify-between px-4 py-4 text-[13px] font-semibold uppercase text-enza-blue-deep"
                >
                  {t("ყველა პროდუქტი")}
                  <span className="text-[12px] font-light text-black/55">{counts.total}</span>
                </Link>
              </li>
              {tree.map((c) => (
                <li key={c.slug}>
                  <button
                    onClick={() => setCategory(c)}
                    className="flex w-full items-center justify-between px-4 py-4 text-left text-[13px] font-light"
                  >
                    <span>{t(c.label)}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-[12px] text-black/55">
                        {counts.category[c.slug] ?? 0}
                      </span>
                      <ChevronRight size={18} className="text-black/55" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {category && (
            <ul className="divide-y divide-line">
              <li>
                <Link
                  href={`/products/${category.slug}`}
                  onClick={close}
                  className="block px-4 py-4 text-[13px] font-semibold uppercase text-enza-blue-deep"
                >
                  {t("ყველას ნახვა")} — {t(category.label)}
                </Link>
              </li>
              {category.subcategories.map((s) => (
                <li key={s.slug}>
                  <Link
                    href={`/products/${category.slug}/${s.slug}`}
                    onClick={close}
                    className="flex items-center justify-between px-4 py-4 text-[13px] font-light"
                  >
                    <span>{t(s.label)}</span>
                    <span className="text-[12px] text-black/55">
                      {counts.sub[`${category.slug}/${s.slug}`] ?? 0}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </nav>

        <div className="shrink-0 border-t border-line px-4 py-4">
          <Link href="/wishlist" onClick={close} className="block py-2 text-[13px] font-light">
            {t("რჩეულები")}
          </Link>
          <Link href="/contact" onClick={close} className="block py-2 text-[13px] font-light">
            {t("კონტაქტი")}
          </Link>
        </div>
      </div>
    </div>
  );
}
