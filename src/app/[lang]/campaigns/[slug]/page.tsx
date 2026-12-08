import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { localeMeta } from "@/lib/page-meta";
import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { notFound } from "next/navigation";
import { CAMPAIGNS } from "@/data/site";
import { primePricing, priceFor } from "@/lib/pricing";
import { hasPrice } from "@/lib/pricing-types";
import { forListing, getCatalogue } from "@/lib/catalogue";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ProductCard } from "@/components/product/ProductCard";
import { SeedStock } from "@/components/product/SeedStock";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return CAMPAIGNS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const t = await serverT();
  const { slug } = await params;
  const c = CAMPAIGNS.find((x) => x.slug === slug);
  if (!c) return { title: t("კამპანია ვერ მოიძებნა") };
  return localeMeta({
    title: c.title,
    description: c.subtitle,
    path: `/campaigns/${c.slug}`,
    images: [c.image].filter((i): i is string => typeof i === "string"),
  });
}

export default async function CampaignPage({ params }: Params) {
  const t = await serverT();
  const { slug } = await params;
  const c = CAMPAIGNS.find((x) => x.slug === slug);
  if (!c) notFound();
  // This page selects on price, which lives outside the catalogue query, so it
  // scans the catalogue rather than filtering in SQL. It is prerendered, and
  // catalogue reads are cached for an hour, so the scan happens at build and
  // at most once an hour afterwards.
  await primePricing();
  // a campaign pick is either a genuinely discounted product (published old
  // price) or a new arrival; it is never selected from catalogue fallback data
  const picks = forListing(
    (await getCatalogue())
      .filter((p) => {
        const r = priceFor(p.sku);
        return (hasPrice(r) && r.oldPrice !== null) || p.isNew;
      })
      .slice(0, 8),
  );

  // §12, §17: the ERP's figure on the cards, not the Excel snapshot's
  return (
    <SeedStock skus={picks.map((p) => p.sku)}>
    <section className="pb-16">
      <div className="eh-container">
        <Breadcrumb trail={[{ label: t("კამპანიები"), href: "/campaigns" }, { label: c.title }]} />
      </div>

      <div className="eh-container">
        <picture>
          {c.mobile && <source media="(max-width: 640px)" srcSet={c.mobile} />}
          <img src={c.image} alt={t(c.title)} className="aspect-[16/7] w-full object-cover" />
        </picture>
      </div>

      <div className="eh-container mt-8 max-w-[760px] text-center">
        <h1 className="eh-display text-[27px] leading-9 lg:text-[36px]">{t(c.title)}</h1>
        <p className="mt-3 text-[16px] font-light text-black/75">{t(c.subtitle)}</p>
        {c.body.map((p, i) => (
          <p key={i} className="mt-4 text-[14px] font-light leading-7 text-black/65">{p}</p>
        ))}
        <Link href={c.cta.href} className="eh-btn eh-btn--filled mt-7">{t(c.cta.label)}</Link>
      </div>

      <div className="eh-container mt-14">
        <h2 className="eh-display mb-6 text-[21px]">{t("კამპანიის პროდუქტები")}</h2>
        <div className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4">
          {picks.map((p) => (
            <ProductCard key={t(p.id)} product={p} />
          ))}
        </div>
      </div>
    </section>
    </SeedStock>
  );
}
