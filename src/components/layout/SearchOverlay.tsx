"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDialog } from "@/lib/useDialog";
import { useRouter } from "next/navigation";
import { searchCategories } from "@/lib/catalog";
import { useCategoryTree } from "@/lib/CatalogueProvider";

import { formatPrice } from "@/lib/format";
import { CloseIcon, SearchIcon } from "@/components/ui/Icons";
import { useCommercialState } from "@/lib/PricingProvider";
import { useLocale, useT } from "@/lib/LocaleProvider";
import { withLocale } from "@/lib/locale";

/**
 * The chips are SEARCHED in Georgian and SHOWN in the reader's language.
 *
 * The catalogue itself is Georgian — `searchCandidates` matches `name_ka` and
 * `subtitle_ka` with ILIKE — so a chip that put „Sofa" into the box would
 * return nothing at all. The word that goes into the query stays Georgian
 * until the catalogue has English text of its own.
 */
const POPULAR = [
  "დივანი", "კუთხის კომპლექტი", "სავარძელი", "საწოლი", "კარადა", "ჟურნალის მაგიდა",
];

/**
 * Header search — an inline expanding field on desktop with a live suggestion
 * panel, mirroring the reference's `header__search-form` + overlay behaviour.
 */
export function SearchOverlay({
  open,
  query,
  onQueryChange,
  onClose,
}: {
  open: boolean;
  query: string;
  onQueryChange: (v: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Suggestions come from /api/search: the catalogue lives in Supabase now and
  // is far too large to ship to the browser just to filter it here.
  const [products, setProducts] = useState<Suggestion[]>([]);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setProducts([]);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : { products: [] }))
        .then((d) => setProducts(d.products ?? []))
        .catch(() => {
          /* aborted or offline — the panel simply shows no suggestions */
        });
    }, 180);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [query]);
  const tree = useCategoryTree();
  const categories = useMemo(() => searchCategories(tree, query, 5), [tree, query]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    router.push(withLocale(locale, `/search?q=${encodeURIComponent(query.trim())}`));
    onClose();
  };

  const panel = useDialog<HTMLDivElement>(open, onClose);

  if (!open) return null;

  return (
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={t("ძებნა")}
      tabIndex={-1}
      className="fixed inset-0 z-[85] flex flex-col"
    >
      <div className="bg-white">
        <div className="eh-container">
        <form onSubmit={submit} className="flex h-[72px] items-center gap-3 md:h-[88px]">
          <SearchIcon size={22} className="shrink-0 text-black" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t("ძებნა")}
            aria-label={t("ძებნა")}
            className="h-full flex-1 border-0 bg-transparent text-[18px] font-light outline-none placeholder:text-black/55"
          />
          <button type="button" onClick={onClose} aria-label={t("ძებნის დახურვა")} className="p-2">
            <CloseIcon size={22} />
          </button>
        </form>
        </div>
      </div>

      <div className="border-t border-line bg-white">
        <div className="eh-container max-h-[calc(100vh-160px)] overflow-y-auto py-7">
          {!query.trim() ? (
            <div>
              <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.06em] text-black/55">
                {t("პოპულარული ძებნები")}
              </p>
              <div className="flex flex-wrap gap-2">
                {POPULAR.map((word) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => onQueryChange(word)}
                    className="border border-line-strong px-4 py-2 text-[12px] font-light transition-colors hover:border-black"
                  >
                    {t(word)}
                  </button>
                ))}
              </div>
            </div>
          ) : products.length === 0 && categories.length === 0 ? (
            <p className="py-6 text-center text-[14px] font-light text-black/60">
              „{query}“ — {t("შედეგი ვერ მოიძებნა. სცადეთ სხვა საკვანძო სიტყვა.")}
            </p>
          ) : (
            <div className="grid gap-8 md:grid-cols-[220px_1fr]">
              <div>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-black/55">
                  {t("კატეგორიები")}
                </p>
                {categories.length === 0 ? (
                  <p className="text-[12px] font-light text-black/55">—</p>
                ) : (
                  <ul className="space-y-2">
                    {categories.map((c) => (
                      <li key={c.href}>
                        <Link
                          href={c.href}
                          onClick={onClose}
                          className="text-[13px] font-light hover:text-enza-blue-deep"
                        >
                          {t(c.label)}
                          {c.parent && <span className="text-black/55"> · {c.parent}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-black/55">
                  {t("პროდუქტები")}
                </p>
                <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
                  {products.map((p) => (
                    <SearchResultCard key={t(p.id)} product={p} onClose={onClose} />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={submit}
                  className="mt-6 text-[12px] font-semibold uppercase tracking-[0.04em] underline underline-offset-4"
                >
                  {t("ყველა შედეგის ნახვა")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <button
        aria-label={t("ძებნის დახურვა")}
        className="flex-1 bg-black/35"
        onClick={onClose}
      />
    </div>
  );
}

/**
 * One search result. Reads the same commercial resolver as every other
 * surface, so a price shown here can never disagree with the product page.
 */
type Suggestion = {
  id: string;
  sku: string;
  name: string;
  subtitle: string;
  image: string | null;
};

function SearchResultCard({
  product,
  onClose,
}: {
  product: Suggestion;
  onClose: () => void;
}) {
  const t = useT();
  const cs = useCommercialState(product.sku);
  const money = cs.price !== null ? formatPrice(cs.price) : null;
  return (
    <Link href={`/p/${t(product.id)}`} onClick={onClose} className="group block">
      <div className="aspect-[738/500] overflow-hidden bg-surface">
        <Image
          src={product.image ?? ""}
          alt={`${t(product.name)} ${t(product.subtitle)}`}
          width={296}
          height={200}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
        />
      </div>
      <p className="mt-2 text-[12px] font-semibold">{t(product.name)}</p>
      <p className="eh-clamp-1 text-[11px] font-light text-black/60">{t(product.subtitle)}</p>
      <p className="mt-1 text-[12px] font-medium">
        {money ? (
          <>
            {money.major}
            <sup>,{money.minor}</sup> ₾
          </>
        ) : (
          <span className="font-light text-black/55">{t(cs.priceLabel ?? "")}</span>
        )}
      </p>
    </Link>
  );
}
