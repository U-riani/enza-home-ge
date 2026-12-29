"use client";

import { useState } from "react";
import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import type { Product } from "@/data/product-shape";
import type { AxisOption } from "@/lib/variants";
import { useT } from "@/lib/LocaleProvider";
import { discountPercent, formatPrice, formatPriceFlat, instalment, formatNumber } from "@/lib/format";
import { availabilityFor } from "@/lib/availability";
import { useOrder } from "@/lib/orders";
import { useStore } from "@/lib/store";
import { useSiteConfig } from "@/lib/SiteConfigProvider";
import { availabilityDot, availabilityTone } from "./AvailabilityBadge";
import {
  CreditCardIcon, HeartIcon, MinusIcon, PinIcon, PlusIcon, TruckIcon,
} from "@/components/ui/Icons";
import { useCommercialState } from "@/lib/PricingProvider";
import { useLiveStock } from "@/lib/LiveStockProvider";

/**
 * Purchase column. The CTA and the status block are driven entirely by the
 * availability engine — nothing about stock or lead time is written per product.
 */
export function ProductBuyBox({
  product,
  axes = { sizes: [], colours: [] },
}: {
  product: Product;
  /**
   * The same item in its other sizes and colours, or nothing.
   *
   * Links, not state: every variant is its own product with its own published
   * price and its own stock, so choosing one is a navigation and the price
   * beside it is always the real one — which is exactly what the owner asked
   * for on 2026-11-14 („50 სმ ღირს 60 ლარი, 100 სმ სხვა ფასია"). Empty on
   * every ungrouped product, and then this column renders as it did before.
   */
  axes?: { sizes: AxisOption[]; colours: AxisOption[]; alternatives?: AxisOption[]; grouped?: boolean };
}) {
  const t = useT();
  const { toggleWishlist, isWished, addToCart } = useStore();
  const { delivery } = useSiteConfig();
  const { open } = useOrder();
  const [swatch, setColor] = useState(product.colors[0]?.name);
  const color=axes.grouped?(product.colourName||product.colors[0]?.name):swatch;
  const [qty, setQty] = useState(1);

  // §17: the prerendered page carries the Master file's lead-time wording, and
  // this replaces the figure with the ERP's once it arrives. A SKU the ERP does
  // not know keeps the static answer rather than becoming "out of stock".
  const live = useLiveStock(product.sku);
  // one resolver decides price text, CTA and cart eligibility
  const cs = useCommercialState(product.sku, live);
  const priced = cs.priceKnown;
  const money = cs.price !== null ? formatPrice(cs.price) : null;
  const off = cs.discount;
  const wished = isWished(product.id);
  const a = cs.availability;
  const maxQty = a.state === "in-stock" ? Math.max(1, a.quantity) : 99;

  return (
    <div className="eh-under-header min-w-0 xl:sticky">
      <div className="flex items-start justify-between gap-3">
        <div>
          {product.badge && (
            <span className="mb-2 inline-block bg-black px-2 py-[3px] text-[10px] font-semibold uppercase tracking-[0.06em] text-white">
              {product.badge}
            </span>
          )}
          <h1 className="eh-display text-[30px] leading-9 lg:text-[36px] lg:leading-10">
            {t(product.name)}
          </h1>
        </div>
        <button
          onClick={() => toggleWishlist(product.id)}
          aria-label={wished ? t("რჩეულებიდან ამოშლა") : t("რჩეულებში დამატება")}
          aria-pressed={wished}
          className={`mt-2 p-2 transition-colors ${wished ? "text-sale" : "text-black/55 hover:text-black"}`}
        >
          <HeartIcon size={22} filled={wished} />
        </button>
      </div>

      <p className="mt-1 text-[12px] leading-4">{t(product.subtitle)}</p>

      <div className="mt-5 flex flex-wrap items-baseline gap-x-3">
        {priced && money ? (
          <>
            {cs.oldPrice !== null && (
              <span className="text-[16px] font-light text-black/55 line-through">
                {formatPriceFlat(cs.oldPrice)}
              </span>
            )}
            <span className={`text-[30px] font-light leading-9 ${off ? "text-sale" : ""}`}>
              {money.major}
              <sup className="text-[16px]">,{money.minor}</sup> ₾
            </span>
            {off && (
              <span className="bg-sale px-2 py-[2px] text-[12px] font-semibold text-white">-{off}%</span>
            )}
          </>
        ) : (
          <span className="text-[20px] font-light leading-8 text-black/65">{t(cs.priceLabel ?? "")}</span>
        )}
      </div>

      <p className="mt-4 text-[12px] leading-4 text-black/70">
        <span className="font-medium text-black">{t("პროდუქტის კოდი:")}</span> {product.sku}
      </p>

      {[
        [t("ზომა"), axes.sizes] as const,
        [t("ფერი"), axes.colours] as const,
        [t("ვარიანტი"), axes.alternatives??[]] as const,
      ].map(([label, options]) => options.length > 0 && (
        <div key={label} className="mt-6">
          <p className="mb-2 text-[12px] font-medium">
            {label}:{" "}
            <span className="font-light text-black/70">
              {options.find((o) => o.current)?.value ?? "—"}
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            {options.map((o) =>
              o.current ? (
                <span
                  key={o.sku}
                  aria-current="true"
                  className="flex h-11 min-w-[72px] items-center justify-center border-2 border-black px-3 text-[12px] font-medium"
                >
                  {t(o.value)}
                </span>
              ) : (
                <Link
                  key={o.sku}
                  href={`/p/${o.slug}`}
                  prefetch={false}
                  className="flex h-11 min-w-[72px] items-center justify-center border border-line-strong px-3 text-[12px] font-light transition-colors hover:border-black"
                >
                  <span>{t(o.value)}{o.otherValue&&<small className="block text-black/60">{t(o.otherValue)}</small>}</span>
                </Link>
              ),
            )}
          </div>
        </div>
      ))}

      {axes.grouped&&axes.sizes.length===0&&(product.sizeName||product.dimensions.size)&&<p className="mt-4 text-[12px] font-medium">{t("ზომა")}: {product.sizeName||product.dimensions.size}</p>}
      {axes.grouped&&axes.colours.length===0&&color&&<p className="mt-4 text-[12px] font-medium">{t("ფერი")}: {color}</p>}
      {(axes.sizes.length > 0 || axes.colours.length > 0 || !!axes.alternatives?.length) && (
        <p className="mt-2 text-[11px] font-light text-black/55">
          {t("არჩევანის შეცვლით იმავე ნივთის სხვა ვარიანტზე გადადიხართ — ფასი და")}
          {t("მარაგი შესაბამისად იცვლება.")}
        </p>
      )}

      {/* The product's OWN colour swatches. Hidden when the variant picker
          above already asks „ფერი": two colour rows on one page, one that
          navigates and one that only highlights a swatch, is a choice nobody
          can read. A product with several fabrics and no variant family keeps
          this row exactly as before. */}
      {!axes.grouped && axes.colours.length === 0 && product.colors.length > 0 && (
        <div className="mt-6">
          <p className="mb-2 text-[12px] font-medium">
            {t("ფერი")}: <span className="font-light text-black/70">{color}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {product.colors.map((c) => (
              <button
                key={t(c.name)}
                onClick={() => setColor(c.name)}
                aria-label={t(c.name)}
                aria-pressed={color === c.name}
                title={t(c.name)}
                className={`h-8 w-8 rounded-full border-2 transition-colors ${
                  color === c.name ? "border-black" : "border-line-strong hover:border-black/40"
                }`}
              >
                <span
                  className="block h-full w-full rounded-full border border-white"
                  style={{ backgroundColor: c.hex }}
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ---------------- availability ---------------- */}
      <div className="mt-6 border border-line p-4">
        <p className={`flex items-center gap-2 text-[14px] font-medium ${availabilityTone[a.state]}`}>
          <span className={`h-[8px] w-[8px] shrink-0 rounded-full ${availabilityDot[a.state]}`} />
          {t(a.label)}
        </p>
        {a.note && <p className="mt-1 pl-[16px] text-[13px] font-light text-black/70">{t(a.note ?? "")}</p>}
        {a.productionType && a.state !== "in-stock" && (
          <p className="mt-2 pl-[16px] text-[11px] font-light text-black/55">
            {t("წარმოების ტიპი:")} {a.productionType}
          </p>
        )}
        {a.isDemo && (
          <p className="mt-3 border-t border-line pt-2 text-[11px] font-light leading-4 text-black/55">
            {t("სადემონსტრაციო მონაცემები — რეალური მარაგი Excel-ის ატვირთვის შემდეგ განახლდება.")}
          </p>
        )}
      </div>

      {/* ---------------- order ---------------- */}
      <div className="mt-4 flex items-center gap-3">
        <div className="flex h-12 items-center border border-line-strong">
          <button
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            aria-label={t("შემცირება")}
            disabled={!a.canOrder}
            className="flex h-full w-11 items-center justify-center disabled:opacity-40"
          >
            <MinusIcon size={16} />
          </button>
          <span className="w-9 text-center text-[14px]">{qty}</span>
          <button
            onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
            aria-label={t("გაზრდა")}
            disabled={!a.canOrder}
            className="flex h-full w-11 items-center justify-center disabled:opacity-40"
          >
            <PlusIcon size={16} />
          </button>
        </div>
        <button
          onClick={() => open(product, qty, color)}
          disabled={cs.cta === "unavailable"}
          className="eh-btn eh-btn--outlined h-12 flex-1 !text-[14px] !font-bold uppercase"
        >
          {t(cs.ctaLabel)}
        </button>
      </div>

      {cs.cartEligible && (
        <button
          onClick={() => addToCart(product, qty, color)}
          className="eh-btn eh-btn--ghost mt-2 h-11 w-full text-[12px] font-light underline underline-offset-4"
        >
          {t("სიაში დამატება")}
        </button>
      )}

      <div className="mt-6 space-y-3 border-t border-line pt-5 text-[12px] font-light text-black/70">
        {cs.instalment !== null && (
          <p className="flex items-center gap-2">
            <CreditCardIcon size={18} className="shrink-0 text-black/60" />
            <span>
              <strong className="font-medium text-black">{formatPriceFlat(cs.instalment ?? 0)}</strong>{" "}
              {t("× 9 თვემდე განვადება")}
            </span>
          </p>
        )}
        <p className="flex items-center gap-2">
          <TruckIcon size={18} className="shrink-0 text-black/60" />
          {formatNumber(delivery.freeOver)} {t("₾-დან მიწოდება და აწყობა უფასოა")}
        </p>
        <p className="flex items-center gap-2">
          <PinIcon size={18} className="shrink-0 text-black/60" />
          <Link href="/stores" className="underline underline-offset-2 hover:text-black">
            {t("მარაგის შემოწმება სალონში")}
          </Link>
        </p>
      </div>
    </div>
  );
}
