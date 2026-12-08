"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { useDialog } from "@/lib/useDialog";
import { ProductCard } from "./ProductCard";
import { CategorySidebar } from "./CategorySidebar";
import { EMPTY_FACETS, SORT_OPTIONS, type Facets, type SortKey } from "@/lib/catalog";
import type { ListingPage, ListingSource } from "@/lib/listing";
import { AVAILABILITY_FILTERS, dataFreshness } from "@/lib/availability";
import { formatNumber } from "@/lib/format";
import { ChevronDown, CloseIcon, FilterIcon, GridIcon, RoomIcon } from "@/components/ui/Icons";

const freshness = dataFreshness();

/** Turns the current view into the query `/api/listing` expects. */
function toParams(source: ListingSource, facets: Facets, sort: SortKey, page: number) {
  const p = new URLSearchParams();
  if (source.kind === "category") {
    if (source.category) p.set("category", source.category);
    if (source.sub) p.set("sub", source.sub);
  } else if (source.kind === "search") {
    p.set("q", source.q);
  } else {
    p.set("outlet", "1");
  }
  for (const v of facets.price) p.append("price", v);
  for (const v of facets.color) p.append("color", v);
  for (const v of facets.size) p.append("size", v);
  for (const v of facets.availability) p.append("avail", v);
  if (sort !== "default") p.set("sort", sort);
  if (page > 1) p.set("page", String(page));
  return p.toString();
}

/**
 * Master catalogue body: category sidebar on the left, filters + grid on the
 * right. Below 1024px the sidebar collapses into the filter drawer.
 *
 * The server sends the first page and the filter counts; filtering, sorting and
 * "show more" ask the server for the next page. This component never holds more
 * than the cards on screen — the catalogue is far too large to hand to a
 * browser, and sending it was costing every visitor 2.4 MB.
 */
export function ListingView({
  source,
  initial,
  category,
  sub,
}: {
  source: ListingSource;
  initial: ListingPage;
  category?: string;
  sub?: string;
}) {
  const t = useT();
  const [facets, setFacets] = useState<Facets>(EMPTY_FACETS);
  const [sort, setSort] = useState<SortKey>("default");
  const [layout, setLayout] = useState<"room" | "product">("room");
  const [openFacet, setOpenFacet] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<"none" | "categories" | "filters" | "sort">("none");

  const [items, setItems] = useState(initial.items);
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(initial.page);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  // counts come from the server and cover the unfiltered category, so ticking
  // one box does not renumber the others
  const { prices, colors, sizes, availability } = initial.facets;
  const avail = useMemo(
    () => new Map(availability.map((a) => [a.value, a.count])),
    [availability],
  );

  /** Guards against an earlier request landing after a later one. */
  const request = useRef(0);

  const fetchPage = useCallback(
    async (next: number, append: boolean) => {
      const ticket = ++request.current;
      setLoading(true);
      setFailed(false);
      try {
        const res = await fetch(`/api/listing?${toParams(source, facets, sort, next)}`);
        if (!res.ok) throw new Error(String(res.status));
        const data: ListingPage = await res.json();
        if (ticket !== request.current) return;
        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setTotal(data.total);
        setPage(data.page);
      } catch {
        if (ticket !== request.current) return;
        // nothing is invented in place of the missing page: the grid keeps what
        // it has and says the rest could not be loaded
        setFailed(true);
      } finally {
        if (ticket === request.current) setLoading(false);
      }
    },
    [source, facets, sort],
  );

  // the first page is already rendered by the server; only changes refetch
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    void fetchPage(1, false);
  }, [facets, sort, fetchPage]);

  const toggle = (key: keyof Facets, value: string) => {
    setFacets((f) => {
      const list = f[key] as string[];
      const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
      return { ...f, [key]: next };
    });
  };

  const activeCount =
    facets.price.length + facets.color.length + facets.size.length + facets.availability.length;
  const clearAll = () => setFacets(EMPTY_FACETS);
  const shown = items.length;

  return (
    <div className="grid gap-8 xl:grid-cols-[236px_minmax(0,1fr)] xl:gap-10">
      {/* ---------------- sidebar (desktop) ---------------- */}
      <aside className="hidden xl:block">
        <div className="eh-under-header sticky">
          <CategorySidebar category={category} sub={sub} />
          {(freshness.inventory.isDemo || freshness.master.isDemo) && (
            <p className="mt-6 border border-line bg-surface p-3 text-[11px] font-light leading-4 text-black/55">
              {t("მარაგის მონაცემები სადემონსტრაციოა — რეალური რაოდენობები Excel-ის")}
              {t("პირველი ატვირთვის შემდეგ გამოჩნდება.")}
            </p>
          )}
        </div>
      </aside>

      <div>
        {/* ---------------- toolbar ---------------- */}
        <div className="border-t-2 border-line-strong">
          <div className="flex flex-wrap items-center justify-between xl:hidden">
            <div className="flex min-w-0">
              <button
                onClick={() => setDrawer("categories")}
                className="whitespace-nowrap border-r border-line px-3 py-3 text-[12px] font-medium uppercase tracking-[0.03em]"
              >
                {t("კატეგორიები")}
              </button>
              <button
                onClick={() => setDrawer("filters")}
                className="flex items-center gap-2 whitespace-nowrap border-r border-line px-3 py-3 text-[12px] font-medium uppercase tracking-[0.03em]"
              >
                <FilterIcon size={16} /> {t("ფილტრი")}{activeCount > 0 && ` (${activeCount})`}
              </button>
              <button
                onClick={() => setDrawer("sort")}
                className="whitespace-nowrap px-3 py-3 text-[12px] font-medium uppercase tracking-[0.03em]"
              >
                {t("დალაგება")}
              </button>
            </div>
            <LayoutToggle layout={layout} setLayout={setLayout} />
          </div>

          <div className="hidden items-center justify-between gap-4 py-5 xl:flex">
            <div className="flex flex-wrap items-center gap-x-6">
              {prices.length > 0 && (
                <FacetDropdown
                  label={t("ფასი")}
                  count={facets.price.length}
                  open={openFacet === "price"}
                  onToggle={() => setOpenFacet(openFacet === "price" ? null : "price")}
                >
                  {prices.map((b) => (
                    <Choice
                      key={t(b.value)}
                      checked={facets.price.includes(b.value)}
                      onChange={() => toggle("price", b.value)}
                      label={`${t(b.label)} (${b.count})`}
                    />
                  ))}
                </FacetDropdown>
              )}

              <FacetDropdown
                label={t("მარაგი")}
                count={facets.availability.length}
                open={openFacet === "availability"}
                onToggle={() => setOpenFacet(openFacet === "availability" ? null : "availability")}
              >
                {AVAILABILITY_FILTERS.filter((a) => (avail.get(a.value) ?? 0) > 0).map((a) => (
                  <Choice
                    key={t(a.value)}
                    checked={facets.availability.includes(a.value)}
                    onChange={() => toggle("availability", a.value)}
                    label={`${t(a.label)} (${avail.get(a.value)})`}
                  />
                ))}
              </FacetDropdown>

              {colors.length > 0 && (
                <FacetDropdown
                  label={t("ფერი")}
                  count={facets.color.length}
                  open={openFacet === "color"}
                  onToggle={() => setOpenFacet(openFacet === "color" ? null : "color")}
                >
                  {colors.map((c) => (
                    <Choice
                      key={t(c.name)}
                      checked={facets.color.includes(c.name)}
                      onChange={() => toggle("color", c.name)}
                      label={`${t(c.name)} (${c.count})`}
                      swatch={c.hex}
                    />
                  ))}
                </FacetDropdown>
              )}

              {sizes.length > 0 && (
                <FacetDropdown
                  label={t("ზომა")}
                  count={facets.size.length}
                  open={openFacet === "size"}
                  onToggle={() => setOpenFacet(openFacet === "size" ? null : "size")}
                >
                  {sizes.map((z) => (
                    <Choice
                      key={z.value}
                      checked={facets.size.includes(z.value)}
                      onChange={() => toggle("size", z.value)}
                      label={`${z.value} (${z.count})`}
                    />
                  ))}
                </FacetDropdown>
              )}

              {activeCount > 0 && (
                <button
                  onClick={clearAll}
                  className="px-2 text-[12px] font-light text-black/60 underline underline-offset-2 hover:text-black"
                >
                  {t("ფილტრების გასუფთავება")}
                </button>
              )}
            </div>

            <div className="flex items-center gap-5">
              <span className="whitespace-nowrap text-[14px] font-light text-black/60">
                {formatNumber(total)} {t("პროდუქტი")}
              </span>
              <label className="flex items-center gap-2 text-[16px] font-light">
                <span className="font-medium">{t("დალაგება")}</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                  aria-label={t("დალაგება")}
                  className="cursor-pointer border-0 bg-transparent py-[6px] text-[16px] font-light outline-none"
                >
                  {SORT_OPTIONS.map((o) => (
                    <option key={t(o.value)} value={t(o.value)}>{t(o.label)}</option>
                  ))}
                </select>
              </label>
              <LayoutToggle layout={layout} setLayout={setLayout} />
            </div>
          </div>
        </div>

        {/* ---------------- grid ---------------- */}
        {shown === 0 && !loading ? (
          <div className="py-24 text-center">
            <p className="text-[15px] font-light text-black/60">
              {t("არჩეული ფილტრებით პროდუქტი ვერ მოიძებნა.")}
            </p>
            <button onClick={clearAll} className="eh-btn eh-btn--outlined mt-5">
              {t("ფილტრების გასუფთავება")}
            </button>
          </div>
        ) : (
          <>
            {/* 3-up at 410px per card with a 64px row gap, as on the reference */}
            <div
              className={`grid gap-x-6 gap-y-16 py-9 ${
                layout === "room"
                  ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
                  : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
              }`}
            >
              {items.map((p, i) => (
                <ProductCard
                  key={t(p.id)}
                  product={p}
                  /* one row's worth; on a phone that is the first card alone,
                     and six eager images was most of a screenful of waste */
                  priority={i < 3}
                  sizes={
                    layout === "room"
                      ? "(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                      : "(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"
                  }
                />
              ))}
            </div>

            <div className="pb-14 text-center">
              <p className="text-[12px] font-light text-black/55">
                {t("ნაჩვენებია")} {formatNumber(shown)} / {formatNumber(total)} {t("პროდუქტი")}
              </p>
              {failed && (
                <p className="mt-2 text-[12px] font-light text-sale">
                  {t("სიის ჩატვირთვა ვერ მოხერხდა — სცადეთ თავიდან.")}
                </p>
              )}
              {shown < total && (
                <button
                  onClick={() => void fetchPage(page + 1, true)}
                  disabled={loading}
                  className="eh-btn eh-btn--outlined mt-4 disabled:opacity-50"
                >
                  {loading ? t("იტვირთება…") : t("მეტის ჩვენება")}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* ---------------- mobile drawers ---------------- */}
      {drawer === "categories" && (
        <Sheet title={t("კატეგორიები")} onClose={() => setDrawer("none")}>
          <CategorySidebar category={category} sub={sub} onNavigate={() => setDrawer("none")} />
        </Sheet>
      )}

      {drawer === "filters" && (
        <Sheet title={t("ფილტრი")} onClose={() => setDrawer("none")}>
          <Group title={t("ფასი")}>
            {prices.map((b) => (
              <Choice
                key={t(b.value)}
                checked={facets.price.includes(b.value)}
                onChange={() => toggle("price", b.value)}
                label={`${t(b.label)} (${b.count})`}
              />
            ))}
          </Group>
          <Group title={t("მარაგი")}>
            {AVAILABILITY_FILTERS.filter((a) => (avail.get(a.value) ?? 0) > 0).map((a) => (
              <Choice
                key={t(a.value)}
                checked={facets.availability.includes(a.value)}
                onChange={() => toggle("availability", a.value)}
                label={`${t(a.label)} (${avail.get(a.value)})`}
              />
            ))}
          </Group>
          <Group title={t("ფერი")}>
            {colors.map((c) => (
              <Choice
                key={t(c.name)}
                checked={facets.color.includes(c.name)}
                onChange={() => toggle("color", c.name)}
                label={`${t(c.name)} (${c.count})`}
                swatch={c.hex}
              />
            ))}
          </Group>
          {sizes.length > 0 && (
            <Group title={t("ზომა")}>
              {sizes.map((z) => (
                <Choice
                  key={z.value}
                  checked={facets.size.includes(z.value)}
                  onChange={() => toggle("size", z.value)}
                  label={`${z.value} (${z.count})`}
                />
              ))}
            </Group>
          )}
          <div className="mt-6 flex gap-3">
            <button onClick={clearAll} className="eh-btn eh-btn--outlined flex-1">{t("გასუფთავება")}</button>
            <button onClick={() => setDrawer("none")} className="eh-btn eh-btn--filled flex-1">
              {formatNumber(total)} {t("პროდუქტი")}
            </button>
          </div>
        </Sheet>
      )}

      {drawer === "sort" && (
        <Sheet title={t("დალაგება")} onClose={() => setDrawer("none")}>
          <ul>
            {SORT_OPTIONS.map((o) => (
              <li key={t(o.value)}>
                <button
                  onClick={() => {
                    setSort(o.value);
                    setDrawer("none");
                  }}
                  className={`w-full border-b border-line py-3 text-left text-[14px] ${
                    sort === o.value ? "font-semibold" : "font-light"
                  }`}
                >
                  {t(o.label)}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}

function LayoutToggle({
  layout, setLayout,
}: { layout: "room" | "product"; setLayout: (l: "room" | "product") => void }) {
  const t = useT();
  return (
    <div className="flex items-center">
      <button
        onClick={() => setLayout("product")}
        aria-pressed={layout === "product"}
        aria-label={t("მჭიდრო ბადე")}
        className={`flex items-center gap-1 px-3 py-2 text-[11px] uppercase ${
          layout === "product" ? "text-black" : "text-black/55"
        }`}
      >
        <GridIcon size={16} />
        <span className="hidden sm:inline">{t("მჭიდრო")}</span>
      </button>
      <button
        onClick={() => setLayout("room")}
        aria-pressed={layout === "room"}
        aria-label={t("ფართო ბადე")}
        className={`flex items-center gap-1 px-3 py-2 text-[11px] uppercase ${
          layout === "room" ? "text-black" : "text-black/55"
        }`}
      >
        <RoomIcon size={16} />
        <span className="hidden sm:inline">{t("ფართო")}</span>
      </button>
    </div>
  );
}

function FacetDropdown({
  label, open, onToggle, count, children,
}: { label: string; open: boolean; onToggle: () => void; count: number; children: React.ReactNode }) {
  return (
    <div className="relative">
      <button
        onClick={onToggle}
        aria-expanded={open}
        className={`flex items-center gap-2 py-[7px] pr-5 text-[16px] font-light transition-colors ${
          count > 0 ? "text-enza-blue-deep" : "hover:text-enza-blue-deep"
        }`}
      >
        {label}
        {count > 0 && <span className="text-black/60">({count})</span>}
        <ChevronDown size={14} className={open ? "rotate-180" : ""} />
      </button>
      {open && (
        <div className="eh-slide-down absolute left-0 top-full z-30 mt-1 max-h-[320px] w-[280px] overflow-y-auto border border-line bg-white p-4 shadow-[0_8px_24px_rgba(0,0,0,0.1)]">
          {children}
        </div>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-6">
      <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.05em]">{title}</p>
      {children}
    </div>
  );
}

function Choice({
  checked, onChange, label, swatch,
}: { checked: boolean; onChange: () => void; label: string; swatch?: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 py-[6px] text-[12px] font-light">
      <input type="checkbox" checked={checked} onChange={onChange} className="h-[14px] w-[14px] accent-black" />
      {swatch && (
        <span className="h-[13px] w-[13px] rounded-full border border-black/15" style={{ backgroundColor: swatch }} />
      )}
      <span>{label}</span>
    </label>
  );
}

function Sheet({
  title, onClose, children,
}: { title: string; onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  // the sheet is only rendered while it is open, so `true` is its open state
  const panel = useDialog<HTMLDivElement>(true, onClose);

  return (
    <div className="fixed inset-0 z-[75] xl:hidden">
      <button aria-label={t("დახურვა")} className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="eh-slide-down absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto bg-white"
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-line bg-white px-4 py-3">
          <span className="text-[13px] font-semibold uppercase tracking-[0.04em]">{title}</span>
          <button onClick={onClose} aria-label={t("დახურვა")} className="p-1">
            <CloseIcon size={20} />
          </button>
        </div>
        <div className="px-4 py-5">{children}</div>
      </div>
    </div>
  );
}
