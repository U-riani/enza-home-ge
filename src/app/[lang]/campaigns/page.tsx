import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";
import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { CAMPAIGNS } from "@/data/site";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export const generateMetadata = metaFor({
  title: "კამპანიები და შეთავაზებები",
  description: "ენზა ჰოუმის მიმდინარე კამპანიები, ფასდაკლებები და სპეციალური შეთავაზებები.",
  path: "/campaigns",
});

export default async function CampaignsPage() {
  const t = await serverT();
  return (
    <section className="eh-container pb-16">
      <Breadcrumb trail={[{ label: t("კამპანიები") }]} />
      <h1 className="eh-display pb-8 text-[27px] leading-9 lg:text-[36px]">{t("კამპანიები")}</h1>

      <div className="grid gap-6 md:grid-cols-2">
        {CAMPAIGNS.map((c) => (
          <Link key={c.slug} href={`/campaigns/${c.slug}`} className="group block">
            <div className="overflow-hidden">
              <img
                src={c.image}
                alt={t(c.title)}
                loading="lazy"
                className="aspect-[16/9] w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
              />
            </div>
            <h2 className="mt-4 text-[18px] font-medium group-hover:text-enza-blue-deep">{t(c.title)}</h2>
            <p className="mt-1 text-[13px] font-light leading-6 text-black/65">{t(c.subtitle)}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
