import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { ABOUT_SECTIONS } from "@/data/help";
import { localeMeta } from "@/lib/page-meta";
import { notFound } from "next/navigation";
import { ABOUT_MENU } from "@/data/site";
import { FlatPage } from "@/components/layout/FlatPage";


type Params = { params: Promise<{ section: string }> };

export function generateStaticParams() {
  return Object.keys(ABOUT_SECTIONS).map((section) => ({ section }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const t = await serverT();
  const { section } = await params;
  const s = ABOUT_SECTIONS[section];
  if (!s) return { title: t("გვერდი ვერ მოიძებნა") };
  return localeMeta({ title: s.title, path: `/about/${section}` });
}

export default async function AboutSectionPage({ params }: Params) {
  const t = await serverT();
  const { section } = await params;
  const s = ABOUT_SECTIONS[section];
  if (!s) notFound();

  return (
    <FlatPage
      title={t(s.title)}
      menu={ABOUT_MENU}
      activeHref={`/about/${section}`}
      trail={[{ label: t("ჩვენ შესახებ"), href: "/about" }, { label: s.title }]}
    >
      {s.body.map((p, i) => (
        <p key={i} className="max-w-[760px] text-[15px] font-light leading-8 text-black/80">
          {p}
        </p>
      ))}
      {s.list && (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {s.list.map((item) => (
            <li key={item} className="py-3 text-[14px] font-light">{item}</li>
          ))}
        </ul>
      )}
    </FlatPage>
  );
}
