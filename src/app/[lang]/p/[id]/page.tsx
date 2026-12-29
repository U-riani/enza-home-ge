import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import Image from "next/image";
import { notFound } from "next/navigation";
import { productImage } from "@/data/product-shape";
import {
  forListing, getCatalogue, getProductBySlug, getProductsIn, getSizeSiblings,
} from "@/lib/catalogue";
import { variantAxes, variantFallbackOptions } from "@/lib/variants";
import { productTitle } from "@/lib/share";
import { localeMeta } from "@/lib/page-meta";
import { categoryBySlug, categoryTree, trailIn } from "@/lib/taxonomy";
import { relatedProducts } from "@/lib/catalog";
import { primePricing, priceFor } from "@/lib/pricing";
import { hasPrice } from "@/lib/pricing-types";
import { commercialStateForQuantity, liveQuantity } from "@/lib/commerce";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ProductGallery } from "@/components/product/ProductGallery";
import { ProductBuyBox } from "@/components/product/ProductBuyBox";
import { ProductSpecs } from "@/components/product/ProductSpecs";
import { ProductVideo } from "@/components/product/ProductVideo";
import { ProductTabs } from "@/components/product/ProductTabs";
import { ProductRail } from "@/components/home/ProductRail";
import { LiveStockSeed } from "@/lib/LiveStockProvider";
import { liveStockFor } from "@/lib/stock-seed";
import { SITE_URL } from "@/lib/site-url";
import { breadcrumbLd, graph } from "@/lib/structured-data";
import { TrustBar } from "@/components/home/TrustBar";

type Params = { params: Promise<{ id: string }> };

/**
 * Stock moves; a page built once does not (§12, §17).
 *
 * The quantity on this page, and the `availability` in its structured data,
 * used to be whatever the baked Excel snapshot said on the day of the build.
 * Now they are read from the ERP mirror during the render, so the figure has
 * to be allowed to go out of date on its own: the page stays static and
 * Vercel re-renders it in the background when it is asked for and older than
 * this.
 *
 * Five minutes is what the catalogue reads already pin these pages to — Next
 * takes the shortest window in the render — so declaring it here changes
 * nothing about how often the page is rebuilt. It is stated because this page
 * now carries a figure that expires, and a stock figure with no stated
 * lifetime is the bug this replaces.
 */
export const revalidate = 300;

export async function generateStaticParams() {
  return (await getCatalogue()).map((p) => ({ id: p.id }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const t = await serverT();
  const { id } = await params;
  const p = await getProductBySlug(id);
  if (!p) return { title: t("პროდუქტი ვერ მოიძებნა") };
  return localeMeta({
    title: productTitle(p.name, p.subtitle),
    description: p.description.slice(0, 160),
    // the slug, not a sentence: `t()` here was a slip of the pass that
    // translated this file, and a dictionary hit would have changed the URL
    path: `/p/${p.id}`,
    /**
     * This product's own photographs and nobody else's. A product with no
     * photograph falls back to the shop's picture rather than to another
     * product's — a blank card is not better, but a wrong product is.
     */
    images: p.images.slice(0, 4).map((i) => productImage(i, "full")),
  });
}

const AVAILABILITY_SCHEMA: Record<string, string> = {
  "in-stock": "https://schema.org/InStock",
  "orderable-mts": "https://schema.org/BackOrder",
  "orderable-mto": "https://schema.org/BackOrder",
  "out-of-stock": "https://schema.org/BackOrder",
  unavailable: "https://schema.org/OutOfStock",
};

export default async function ProductPage({ params }: Params) {
  const t = await serverT();
  const { id } = await params;
  const product = await getProductBySlug(id);
  if (!product) notFound();

  // the owner's tree, so a renamed or moved category reads correctly in the
  // breadcrumb instead of keeping the name it had when the site was built
  const tree = await categoryTree();
  const category = categoryBySlug(tree, product.category);
  const sub = product.subcategories[0];
  const trail = [
    ...trailIn(tree, product.category, sub).slice(1),
    { label: product.name, href: `/p/${t(product.id)}` },
  ];
  // structured data must quote the same figure the page shows
  await primePricing();
  const resolved = priceFor(product.sku);
  // neighbours come from this product's own category, not from a full
  // catalogue load: this page renders 3,204 times at build and again on every
  // revalidation
  const related = forListing(relatedProducts(await getProductsIn(product.category), product, 10));

  // §12, §17: the live figure, read here rather than only in the browser, so
  // the prerendered HTML and the structured data below state what the ERP says
  // and not what an Excel file said in September. The cards underneath are
  // seeded from the same answer, because a page that showed one quantity in
  // the buy box and another on a card is the bug this provider exists for.
  /**
   * The other sizes AND colours of this product, where a person has grouped
   * them (owner's request, 2026-11-14 — sizes alone shipped as item 5).
   *
   * Links rather than state: each variant is its own product with its own
   * published price and its own stock, so changing size or colour navigates
   * and the figures on the page are always that product's own. Empty for
   * everything ungrouped, and the buy box then draws no row at all.
   */
  const siblings=await getSizeSiblings(product);
  const axes = {...variantAxes(siblings, product.sku), alternatives:variantFallbackOptions(siblings,product.sku),grouped:siblings.length>1};

  const seed = await liveStockFor([product.sku, ...related.map((r) => r.sku)]);
  const commercial = commercialStateForQuantity(
    product.sku, resolved, liveQuantity(seed[product.sku]),
  );

  // An Offer is emitted only when a published official price backs it. Quoting
  // the unconfirmed catalogue figure here would publish an invented price to
  // search engines, so an unpriced product simply carries no offer.
  const url = `${SITE_URL}/p/${t(product.id)}`;
  const jsonLd = graph({
    "@type": "Product",
    "@id": `${url}#product`,
    url,
    name: `${t(product.name)} ${t(product.subtitle)}`.trim(),
    sku: product.sku,
    image: product.images.map((i) => productImage(i, "full")),
    description: product.description,
    brand: { "@type": "Brand", name: "Enza Home" },
    category: category?.label,
    ...(commercial.priceKnown && hasPrice(resolved)
      ? {
          offers: {
            "@type": "Offer",
            // Google requires the offer to name the page it is sold on;
            // without it the offer is ignored and the product loses its rich
            // result. `priceValidUntil` is NOT emitted: the published price
            // list carries no expiry, so any date here would be invented.
            url,
            priceCurrency: resolved.currency,
            price: resolved.price,
            availability: AVAILABILITY_SCHEMA[commercial.stockState],
            itemCondition: "https://schema.org/NewCondition",
            seller: { "@id": `${SITE_URL}/#organization` },
          },
        }
      : {}),
  },
  // the trail the page already draws, said again for a crawler — a catalogue
  // this deep is navigated by its hierarchy
  breadcrumbLd(SITE_URL, trail));

  return (
    <LiveStockSeed stock={seed}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <section className="eh-container">
        <Breadcrumb trail={trail} />

        <div className="grid gap-8 pb-12 xl:grid-cols-[minmax(0,851fr)_minmax(0,383fr)] xl:gap-11">
          <ProductGallery images={product.images} alt={`${t(product.name)} ${t(product.subtitle)}`.trim()} />
          <div className="min-w-0">
            <ProductBuyBox key={product.sku} product={product} axes={axes} />
          </div>
        </div>
      </section>

      {/* description + structured dimensions/specs */}
      <section className="border-t border-line bg-surface py-12 lg:py-16">
        <div className="eh-container">
          <p className="mx-auto max-w-[760px] text-center text-[14px] font-light leading-7 text-black/75">
            {product.description}
          </p>

          <div className="mt-10 grid gap-8 lg:grid-cols-2 lg:items-start">
            <div className="bg-white p-8">
              {product.features.length > 0 && (
                <>
                  <h2 className="mb-4 text-[13px] font-semibold uppercase tracking-[0.05em]">
                    {t("მახასიათებლები")}
                  </h2>
                  <ul className="mb-8 space-y-2">
                    {product.features.map((f) => (
                      <li key={f} className="flex gap-2 text-[13px] font-light text-black/75">
                        <span className="mt-[7px] h-[4px] w-[4px] shrink-0 rounded-full bg-black/50" />
                        {f}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <ProductSpecs dimensions={product.dimensions} specs={product.specs} />
            </div>

            {product.images.length > 0 && (
              <Image
                src={product.images[product.images.length - 1]}
                alt={`${t(product.name)} ${t("ინტერიერში")}`}
                width={840}
                height={474}
                loading="lazy"
                className="h-auto w-full object-cover"
              />
            )}
          </div>
        </div>
      </section>

      {product.video && (
        <ProductVideo
          src={product.video}
          poster={product.images[0]}
          title={`${t(product.name)} ${t(product.subtitle)}`.trim()}
        />
      )}

      <ProductTabs />
      <TrustBar />

      <ProductRail
        title={t("მსგავსი პროდუქტები")}
        products={related}
      />
    </LiveStockSeed>
  );
}
