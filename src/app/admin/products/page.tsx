import { ExportButton } from "@/components/admin/ExportButton";
import Link from "next/link";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { identity } from "@/lib/staff-admin";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { finderCatalogue, type FinderData } from "@/lib/products-admin";
import {
  applyFinderFilter, finderFacets, finderPage, finderPages, finderParams,
  parseFinderFilter,
} from "@/lib/product-finder";
import { ProductFilters } from "@/components/admin/ProductFilters";

export const dynamic = "force-dynamic";

/**
 * Finding the product to correct (owner's item 2, reworked on their request
 * 2026-11-13).
 *
 * IT USED TO BE A SEARCH BOX AND NOTHING ELSE, with a comment explaining that
 * „a list of 4,355 is not a screen anybody uses". The owner's answer was that
 * they do not always know what to type: they want to pick a category, tick a
 * colour and look at what is there, the way the live site lets a customer. So
 * the whole catalogue is on screen now, filtered by the panel above it and
 * paged sixty at a time — the total always says how many there really are.
 *
 * The search box is unchanged in what it accepts (SKU or name) and now also
 * reads the description, because it is the same text filter as 4.1.
 *
 * The editing form behind each row is untouched: `/admin/products/[sku]`.
 */
export default async function AdminProducts({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const who = await identity();
  if (!can(who.role, "catalogue.edit")) return <NoPermission />;

  if (!ADMIN_DB_READY) {
    return (
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">წაკითხვა არ არის კონფიგურირებული.</p>
        <p className="mt-2 text-black/70">
          დაამატეთ <code className="bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> Vercel-ში.
        </p>
      </div>
    );
  }

  // the filter is read from the URL, so a filtered list can be reloaded,
  // bookmarked and sent to somebody else
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.append(key, value);
    else if (Array.isArray(value)) for (const v of value) params.append(key, v);
  }
  const filter = parseFinderFilter(params);

  /**
   * 🔴 A failed read must not look like an empty catalogue.
   *
   * `read()` reports the database's own message above the list instead of
   * drawing „ვერაფერი მოიძებნა" over a shop with 4,355 products — the same
   * mistake the orders screen was fixed for.
   */
  const EMPTY: FinderData = {
    rows: [], categories: new Map(), subs: new Map(),
    coloursError: null, textError: null,
  };
  const { value: data, error } = await read(finderCatalogue(filter.q), EMPTY);

  const found = applyFinderFilter(data.rows, filter);
  const facets = finderFacets(data.rows, filter, {
    categories: data.categories, subs: data.subs,
  });
  const pages = finderPages(found.length);
  /**
   * Clamped to what exists. `?page=400` on a 54-page list used to render an
   * empty `<ul>` with the total still saying 3,204 — a blank screen that reads
   * as „the list is broken" rather than „there is no page 400". Found by
   * walking the real screen, not by a test.
   */
  const current = Math.min(filter.page, pages);
  const page = finderPage(found, current);
  const hidden = found.filter((r) => !r.visible).length;

  return (
    <div className="space-y-5">
      {error && <ReadFailure what="პროდუქტების სია" error={error} />}
      {data.coloursError && <ReadFailure what="ფერები" error={data.coloursError} />}
      {data.textError && (
        <ReadFailure what="აღწერებში ძებნა" error={data.textError} />
      )}

      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-[20px] font-semibold">პროდუქტის შესწორება</h1>
          <ExportButton table="products" />
        </div>
        <p className="mt-1 max-w-3xl text-[13px] font-light leading-6 text-black/60">
          ხელით შესწორება იმპორტს არ ემორჩილება: შენახული მნიშვნელობა ცალკე
          ინახება და მომდევნო Excel-ატვირთვა მას ვერ წაშლის. სიაში ყველა
          პროდუქტია — დამალულების ჩათვლით, რადგან პროდუქტი ხშირად სწორედ
          იმიტომაა დამალული, რომ რამე არასწორია.
        </p>
      </div>

      <ProductFilters facets={facets} total={found.length} shown={page.length} />

      {found.length === 0 ? (
        <div className="border border-line py-16 text-center text-[13px] font-light text-black/55">
          {data.rows.length === 0
            ? "პროდუქტი ჯერ არ არის."
            : "ამ პირობებით პროდუქტი ვერ მოიძებნა — მოხსენით ერთი ფილტრი."}
        </div>
      ) : (
        <>
          {hidden > 0 && (
            <p className="text-[12px] font-light text-black/60">
              მათ შორის დამალული: <strong className="font-medium">{hidden}</strong>
            </p>
          )}

          <ul className="divide-y divide-line border border-line">
            {page.map((p) => (
              <li key={p.sku} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-[13px]">
                <span className="w-28 shrink-0 font-medium">{p.sku}</span>
                <span className="min-w-0 flex-1 truncate font-light">{p.name}</span>
                {p.size && (
                  <span className="shrink-0 text-[11px] font-light text-black/60">{p.size}</span>
                )}
                {p.corrected && (
                  <span
                    title="ხელით შესწორებული ველი აქვს"
                    className="shrink-0 bg-surface px-2 py-[2px] text-[10px] font-light text-black/60"
                  >
                    შესწორებული
                  </span>
                )}
                {!p.visible && (
                  <span className="shrink-0 bg-surface px-2 py-[2px] text-[10px] font-light text-black/60">
                    დამალული
                  </span>
                )}
                <Link
                  href={`/admin/products/${encodeURIComponent(p.sku)}`}
                  className="shrink-0 text-[12px] font-medium underline underline-offset-2"
                >
                  შესწორება
                </Link>
              </li>
            ))}
          </ul>

          {pages > 1 && (
            <nav className="flex flex-wrap items-center gap-2 pt-1 text-[12px]">
              {current > 1 && (
                <Link
                  href={`/admin/products${finderParams({ ...filter, page: current - 1 })}`}
                  className="border border-line-strong px-3 py-1 font-light"
                >
                  ← წინა
                </Link>
              )}
              <span className="font-light text-black/60">
                გვერდი {current} / {pages}
              </span>
              {current < pages && (
                <Link
                  href={`/admin/products${finderParams({ ...filter, page: current + 1 })}`}
                  className="border border-line-strong px-3 py-1 font-light"
                >
                  შემდეგი →
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
