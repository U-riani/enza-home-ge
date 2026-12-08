import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";
import { mediaUrl } from "@/lib/media";
import { ABOUT_CONTENT, ABOUT_MENU } from "@/data/site";
import { FlatPage } from "@/components/layout/FlatPage";

export const generateMetadata = metaFor({
  title: "ჩვენ შესახებ",
  description:
    "ენზა ჰოუმი — Yataş Group-ის კონცეპტ-ბრენდი. ხელმისაწვდომი დიზაინი, ათასობით არჩევანი და 300-ზე მეტი სალონი მსოფლიოში.",
  path: "/about",
});

export default async function AboutPage() {
  const t = await serverT();
  return (
    <FlatPage
      banner={mediaUrl("page.about.banner")}
      title={t(ABOUT_CONTENT.title)}
      menu={ABOUT_MENU}
      activeHref="/about"
      trail={[{ label: t("ჩვენ შესახებ") }]}
    >
      <p className="max-w-[760px] text-[15px] font-light leading-8 text-black/80">
        {t(ABOUT_CONTENT.intro)}
      </p>

      <div className="mt-10 grid gap-8 sm:grid-cols-2">
        {ABOUT_CONTENT.blocks.map((b) => (
          <div key={t(b.title)} className="border-t border-line pt-5">
            <h2 className="text-[15px] font-medium">{t(b.title)}</h2>
            <p className="mt-2 text-[14px] font-light leading-7 text-black/70">{t(b.text)}</p>
          </div>
        ))}
      </div>
    </FlatPage>
  );
}
