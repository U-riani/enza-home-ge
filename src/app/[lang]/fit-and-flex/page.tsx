import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";
import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { TrustBar } from "@/components/home/TrustBar";
import { ProductRail } from "@/components/home/ProductRail";
import { SeedStock } from "@/components/product/SeedStock";
import { forListing, getProductsIn } from "@/lib/catalogue";

export const generateMetadata = metaFor({
  title: "FIT & FLEX — მოდულური სისტემა",
  description:
    "FIT & FLEX — ენზა ჰოუმის მოდულური სისტემა, რომელიც თქვენს კვადრატულ მეტრებს ერგება. კარადა, TV ზონა, სამუშაო ადგილი და მისაღები ერთ ენაზე.",
  path: "/fit-and-flex",
});

const HERO =
  "https://akn-enza.a-cdn.akinoncloud.com/cms/2026/06/12/0233824d-1c0f-43d6-b94c-ddaa667d9ec8.jpg";

const PILLARS = [
  ["იზომება შენს სივრცეზე", "მოდულების სიგანე და სიმაღლე ირჩევა ოთახის რეალური ზომებით — არა პირიქით."],
  ["იზრდება შენთან ერთად", "დღეს ერთი სექცია, ერთი წლის შემდეგ — კიდევ ორი. იგივე ფერი, იგივე ფაქტურა."],
  ["ერთი ვიზუალური ენა", "მისაღები, საძინებელი, ანტრე და სამუშაო ზონა ერთ სისტემაში რჩება."],
];

export default async function FitAndFlexPage() {
  const t = await serverT();
  const [wardrobes, tvUnits] = await Promise.all([
    getProductsIn("bedroom", "wardrobes"),
    getProductsIn("dining", "tv-units"),
  ]);
  const related = forListing([...wardrobes.slice(0, 5), ...tvUnits.slice(0, 5)]);

  // §12, §17: the ERP's figure on the rail's cards, not the Excel snapshot's
  return (
    <SeedStock skus={related.map((p) => p.sku)}>
      <section className="eh-container">
        <Breadcrumb trail={[{ label: "FIT & FLEX" }]} />
      </section>

      <section className="eh-container">
        <div className="relative">
          <img src={HERO} alt={t("FIT & FLEX მოდულური სისტემა")} className="aspect-[1278/560] w-full object-cover" />
          <span
            className="absolute inset-0"
            style={{
              backgroundImage:
                "linear-gradient(90deg, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.8) 30%, rgba(255,255,255,0) 62%)",
            }}
            aria-hidden
          />
          <div className="absolute inset-y-0 left-0 flex w-[80%] max-w-[520px] flex-col justify-center px-6 sm:px-12">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-enza-blue-deep sm:text-[12px]">
              FIT &amp; FLEX
            </span>
            <h1 className="eh-display mt-2 text-[24px] leading-[1.15] text-ink sm:text-[38px] lg:text-[46px]">
              {t("რამდენ კვადრატულ მეტრში ეტევა შენი ოცნებები?")}
            </h1>
            <p className="mt-3 max-w-[420px] text-[13px] font-light leading-5 text-ink/80 sm:text-[15px]">
              {t("მოდულური სისტემა, რომელიც შენს სივრცეს ერგება — და არა შენ სივრცეს.")}
            </p>
            <Link href="/products/bedroom/wardrobes" className="eh-btn eh-btn--filled mt-5 self-start !px-8 !py-[10px] !text-[12px]">
              {t("მოდულების ნახვა")}
            </Link>
          </div>
        </div>
      </section>

      <section className="eh-container py-12 lg:py-16">
        <div className="grid gap-8 sm:grid-cols-3">
          {PILLARS.map(([title, text]) => (
            <div key={title} className="border-t border-line pt-5">
              <h2 className="text-[15px] font-medium">{t(title)}</h2>
              <p className="mt-2 text-[14px] font-light leading-7 text-black/70">{t(text)}</p>
            </div>
          ))}
        </div>
      </section>

      <TrustBar />
      <ProductRail title={t("სისტემის მოდულები")} products={related} />
    </SeedStock>
  );
}
