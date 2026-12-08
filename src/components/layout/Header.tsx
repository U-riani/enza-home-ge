"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { categoryNav, UTILITY_LINKS, type NavItem } from "@/data/navigation";
import { useCategoryTree } from "@/lib/CatalogueProvider";
import { Logo } from "@/components/ui/Logo";
import { CartIcon, HeartIcon, SearchIcon, UserIcon } from "@/components/ui/Icons";
import { CategoryMegaMenu, MasterMegaMenu } from "./CategoryMegaMenu";
import { MobileMenu } from "./MobileMenu";
import { SearchOverlay } from "./SearchOverlay";
import { AnnouncementBar } from "./AnnouncementBar";
import { useStore } from "@/lib/store";
import { LanguageSwitch } from "./LanguageSwitch";
import { useT } from "@/lib/LocaleProvider";
import { stripLocale } from "@/lib/locale";

export function Header() {
  const pathname = usePathname();
  const t = useT();
  /**
   * The address without its language, because that is what the links are
   * written as: „/ka/products" has to recognise itself in „/products" or the
   * category row would light up nothing at all in Georgian and nothing in
   * English.
   */
  const here = stripLocale(pathname);
  // the owner's categories, not a compiled list — see `lib/taxonomy.ts`
  const tree = useCategoryTree();
  const navItems = useMemo(() => categoryNav(tree), [tree]);
  const { cartCount, wishlist, openDrawer } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [stuck, setStuck] = useState(false);
  const closeTimer = useRef<number | null>(null);

  useEffect(() => {
    setOpenId(null);
    setMobileOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 120);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenId(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const openMega = (id: string) => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setOpenId(id);
  };
  const scheduleClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpenId(null), 140);
  };
  const menuId = (item: NavItem) => (item.master ? "__all" : item.category ?? null);
  const active = navItems.find((i) => menuId(i) === openId) ?? null;

  const isActive = (href: string) =>
    href === "/products" ? here === "/products" : here.startsWith(href);

  return (
    <>
      {/**
        * 🔴 THE ANNOUNCEMENT BAR IS OUTSIDE THE PINNED BOX, AND THE PINNED BOX
        * IS THE WRAPPER — NOT THE HEADER INSIDE IT.
        *
        * `position: sticky` sticks within its PARENT: once the parent's
        * bottom edge reaches the top of the screen, the sticky child leaves
        * with it. The header was sticky inside a wrapper exactly as tall as
        * the announcement bar plus itself, so it had 40px of travel and then
        * scrolled away like anything else. Moving the bar out and pinning the
        * wrapper — a direct child of the page — gives it the whole document
        * to stick against, and lets the announcement scroll off while the
        * search and the navigation stay.
        *
        * The other half of this is in `globals.css`: `body` had
        * `overflow-x: hidden`, which made it a scrolling box and disabled
        * sticky outright.
        */}
      <AnnouncementBar />

      <div
        className={`sticky top-0 z-40 bg-white transition-shadow ${
          stuck ? "shadow-[0_2px_10px_rgba(0,0,0,0.06)]" : ""
        }`}
      >
        <header
          className="border-b border-line bg-white"
          onMouseLeave={scheduleClose}
        >
          {/* ---- top row ---- */}
          <div className="eh-container flex h-[52px] items-center gap-4 lg:h-[94px]">
            <button
              className="-ml-1 flex h-10 w-10 flex-col items-center justify-center gap-[5px] lg:hidden"
              aria-label={t("მენიუ")}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <span className="block h-[2px] w-[22px] bg-black" />
              <span className="block h-[2px] w-[22px] bg-black" />
              <span className="block h-[2px] w-[22px] bg-black" />
            </button>

            <Link href="/" aria-label={t("ენზა ჰოუმ საქართველო — მთავარი")} className="mx-auto shrink-0 lg:mx-0">
              <Logo className="h-[18px] w-auto lg:h-[24px]" />
            </Link>

            <div className="ml-8 hidden flex-1 items-center gap-1 lg:flex">
              {UTILITY_LINKS.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`px-4 text-[12px] font-light leading-4 transition-colors hover:text-enza-blue-deep ${
                    l.highlight ? "font-bold text-enza-blue-deep" : ""
                  }`}
                >
                  {t(l.label)}
                </Link>
              ))}
            </div>

            <LanguageSwitch className="ml-auto mr-1 lg:ml-0 lg:mr-3" />

            <ul className="flex items-center gap-1 lg:gap-2">
              <li className="hidden lg:block">
                <button
                  onClick={() => {
                    setOpenId(null);
                    setSearchOpen(true);
                  }}
                  aria-label={t("ძებნა")}
                  className="flex h-10 w-10 items-center justify-center transition-colors hover:text-enza-blue-deep"
                >
                  <SearchIcon size={20} />
                </button>
              </li>
              <li className="hidden lg:block">
                <Link
                  href="/wishlist"
                  aria-label={t("რჩეულები")}
                  className="relative flex h-10 w-10 items-center justify-center transition-colors hover:text-enza-blue-deep"
                >
                  <HeartIcon size={20} />
                  {wishlist.length > 0 && <Badge n={wishlist.length} />}
                </Link>
              </li>
              <li>
                <Link
                  href="/account"
                  aria-label={t("ჩემი ანგარიში")}
                  className="flex h-10 w-10 items-center justify-center transition-colors hover:text-enza-blue-deep"
                >
                  <UserIcon size={20} />
                </Link>
              </li>
              <li>
                <button
                  onClick={openDrawer}
                  aria-label={t("შეკვეთის სია")}
                  className="relative flex h-10 w-10 items-center justify-center transition-colors hover:text-enza-blue-deep"
                >
                  <CartIcon size={20} />
                  <Badge n={cartCount} always />
                </button>
              </li>
            </ul>
          </div>

          {/* ---- mobile search row ---- */}
          <div className="border-t border-line lg:hidden">
            <button
              onClick={() => setSearchOpen(true)}
              className="eh-container flex h-[46px] w-full items-center gap-3 text-left"
            >
              <SearchIcon size={20} />
              <span className="text-[15px] font-light text-black/55">{t("ძებნა")}</span>
            </button>
          </div>

          {/* ---- category row — the reference's full nav, not a reduced set ---- */}
          <nav className="hidden border-t border-line lg:block" aria-label={t("მთავარი ნავიგაცია")}>
            <ul className="eh-container eh-scrollbar-none flex items-stretch justify-center overflow-x-auto">
              {navItems.map((item) => {
                const id = menuId(item);
                const on = id !== null && openId === id;
                return (
                  <li
                    key={item.href}
                    className="flex shrink-0 items-stretch"
                    onMouseEnter={() => (id ? openMega(id) : scheduleClose())}
                  >
                    <Link
                      href={item.href}
                      aria-haspopup={id ? "true" : undefined}
                      aria-expanded={id ? on : undefined}
                      className={`flex items-center whitespace-nowrap px-[9px] py-[22px] text-[11px] font-semibold uppercase leading-4 tracking-[0.05em] transition-colors xl:px-3 ${
                        item.tone === "outlet"
                          ? "text-outlet"
                          : item.tone === "brand"
                            ? "text-enza-blue-deep"
                            : ""
                      } ${on || isActive(item.href) ? "text-enza-blue-deep" : "hover:text-enza-blue-deep"}`}
                    >
                      {item.short ? t(item.short) : t(item.label)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {active && openId && (
            <div
              className="absolute inset-x-0 top-full hidden lg:block"
              onMouseEnter={() => openMega(openId)}
              onMouseLeave={scheduleClose}
            >
              {active.master ? (
                <MasterMegaMenu onNavigate={() => setOpenId(null)} />
              ) : (
                <CategoryMegaMenu category={active.category!} onNavigate={() => setOpenId(null)} />
              )}
            </div>
          )}

          <SearchOverlay
            open={searchOpen}
            query={query}
            onQueryChange={setQuery}
            onClose={() => setSearchOpen(false)}
          />
        </header>
      </div>

      <MobileMenu open={mobileOpen} onClose={() => setMobileOpen(false)} />
    </>
  );
}

function Badge({ n, always }: { n: number; always?: boolean }) {
  if (!always && n === 0) return null;
  return (
    <span className="absolute right-0 top-1 min-w-[16px] rounded-full bg-black px-[4px] text-center text-[10px] font-medium leading-4 text-white">
      {n}
    </span>
  );
}
