"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { finderIsEmpty, parseFinderFilter, type FinderFacets } from "@/lib/product-finder";

/**
 * The filter panel above the product list (owner's request, 2026-11-13, 4.1–4.5).
 *
 * Built the way `OrdersToolbar` is, and for the same reason: THE FILTER LIVES
 * IN THE URL, not in component state. „open this and you'll see what I'm
 * looking at" is most of what a finder is for, and it also means the server
 * does the filtering over the whole catalogue — the browser never receives
 * 4,355 products in order to show sixty.
 *
 * The options themselves are counted on the server from the catalogue, so
 * nothing here is a hard-coded list of sizes or colours that could drift from
 * what the shop actually sells.
 */
export function ProductFilters({
  facets,
  total,
  shown,
}: {
  facets: FinderFacets;
  total: number;
  shown: number;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const filter = parseFinderFilter(new URLSearchParams(params.toString()));
  const [q, setQ] = useState(filter.q);

  /**
   * One navigation per change. `page` is always dropped: staying on page 4 of
   * a filter that now has two results shows an empty screen and reads as
   * „nothing matches".
   */
  const go = (edit: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(params.toString());
    edit(p);
    p.delete("page");
    router.push(`/admin/products${p.toString() ? `?${p}` : ""}`);
  };

  const set = (key: string, value: string) =>
    go((p) => { if (value) p.set(key, value); else p.delete(key); });

  /** Ticking and unticking one value of a repeated parameter. */
  const toggle = (key: string, value: string) =>
    go((p) => {
      const on = p.getAll(key);
      p.delete(key);
      for (const v of on.includes(value) ? on.filter((x) => x !== value) : [...on, value]) {
        p.append(key, v);
      }
    });

  const chip = (active: boolean) =>
    `border px-2 py-1 text-[11px] leading-4 ${
      active ? "border-black bg-black text-white" : "border-line-strong font-light text-black/75"
    }`;

  return (
    <div className="space-y-3 border border-line bg-white p-4">
      <form
        onSubmit={(e) => { e.preventDefault(); set("q", q); }}
        className="flex flex-wrap items-end gap-2"
      >
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">პროდუქტი</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="სახელი · აღწერა · SKU"
            className="h-9 w-72 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
          />
        </label>
        <button type="submit" className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[11px]">
          ძებნა
        </button>

        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">კატეგორია</span>
          <select
            value={filter.category}
            // changing the category drops the subcategory with it: a sofa
            // subcategory under „საძინებელი" finds nothing and looks broken
            onChange={(e) => go((p) => {
              p.delete("sub");
              if (e.target.value) p.set("cat", e.target.value); else p.delete("cat");
            })}
            className="h-9 min-w-[180px] border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black"
          >
            <option value="">ყველა კატეგორია</option>
            {facets.categories.map((c) => (
              <option key={c.value} value={c.value}>{c.label} ({c.count})</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">ქვე-კატეგორია</span>
          <select
            value={filter.sub}
            onChange={(e) => set("sub", e.target.value)}
            disabled={facets.subs.length === 0}
            className="h-9 min-w-[180px] border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black disabled:bg-surface disabled:text-black/55"
          >
            <option value="">
              {facets.subs.length === 0 ? "ქვე-კატეგორია არ არის" : "ყველა ქვე-კატეგორია"}
            </option>
            {facets.subs.map((s) => (
              <option key={s.value} value={s.value}>{s.label} ({s.count})</option>
            ))}
          </select>
        </label>

        <span className="ml-auto text-[12px] font-light text-black/60">
          ნაპოვნია <strong className="font-medium text-black">{total}</strong>
          {shown < total && <> · ნაჩვენებია {shown}</>}
        </span>
      </form>

      {/* 4.4 — several sizes at once. Every size the filtered catalogue
          actually has, scrollable rather than cut off at an arbitrary number:
          a size that is not offered is a product that cannot be found. */}
      {facets.sizes.length > 0 && (
        <div>
          <p className="mb-1 text-[11px] font-medium">
            ზომები
            {filter.sizes.length > 0 && (
              <button
                type="button"
                onClick={() => go((p) => p.delete("size"))}
                className="ml-2 font-light underline underline-offset-2 text-black/60"
              >
                მოხსნა ({filter.sizes.length})
              </button>
            )}
          </p>
          <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
            {facets.sizes.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => toggle("size", s.value)}
                className={chip(filter.sizes.includes(s.value))}
              >
                {s.label} <span className="font-light opacity-70">{s.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4.5 — colours, by family, exactly as the storefront filter groups
          them, so the panel finds what a customer would find. */}
      {facets.colours.length > 0 && (
        <div>
          <p className="mb-1 text-[11px] font-medium">
            ფერები
            {filter.colours.length > 0 && (
              <button
                type="button"
                onClick={() => go((p) => p.delete("colour"))}
                className="ml-2 font-light underline underline-offset-2 text-black/60"
              >
                მოხსნა ({filter.colours.length})
              </button>
            )}
          </p>
          <div className="flex flex-wrap gap-1">
            {facets.colours.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => toggle("colour", c.value)}
                className={`${chip(filter.colours.includes(c.value))} inline-flex items-center gap-1.5`}
              >
                <span
                  aria-hidden
                  className="inline-block h-3 w-3 border border-black/15"
                  style={{ background: c.hex }}
                />
                {c.label} <span className="font-light opacity-70">{c.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!finderIsEmpty(filter) && (
        <button
          type="button"
          onClick={() => { setQ(""); router.push("/admin/products"); }}
          className="text-[11px] font-light underline underline-offset-2 text-black/60"
        >
          ყველა ფილტრის მოხსნა
        </button>
      )}
    </div>
  );
}
