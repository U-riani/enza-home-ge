"use client";

import type { CardProduct } from "@/data/product-shape";
import { useT } from "@/lib/LocaleProvider";
import { ProductCard } from "@/components/product/ProductCard";
import { ResponsiveCarousel } from "@/components/ui/Carousel";

/**
 * Product rail — the reference's `personaclick-recommend` block.
 *
 * Measured live on enzahome.com.tr:
 *   block        padding 0 32px, no vertical padding
 *   title        21px / weight 100 display serif, centred, margin-bottom 32
 *   (no subtitle element — the reference block carries a title only)
 *   items        465 tall, three 466px cards per view; the block breaks out
 *                of the 1278px site container to 1376px (left 32 at vw 1440)
 *   → 26 + 32 + 465 = 523, against the reference's measured 522.
 *
 * The block heading is server-personalised on the reference and differs
 * between sessions ("Çok Satanlar" and "Online Özel Ürünleri Keşfet!" were
 * both observed), so the Georgian heading is passed in by the page.
 */
export function ProductRail({
  title,
  products,
}: {
  title: string;
  products: CardProduct[];
}) {
  const t = useT();
  if (products.length === 0) return null;

  return (
    <section aria-label={title}>
      <div className="eh-container eh-container--wide">
        <h2 className="eh-display mb-6 text-center text-[18px] font-extralight leading-[26px] lg:mb-8 lg:text-[21px]">
          {title}
        </h2>

        <ResponsiveCarousel base={1} md={2} lg={3} gap={20} ariaLabel={title}>
          {products.map((p) => (
            <ProductCard key={t(p.id)} product={p} rail sizes="(max-width: 639px) 80vw, (max-width: 1023px) 45vw, 30vw" />
          ))}
        </ResponsiveCarousel>
      </div>
    </section>
  );
}
