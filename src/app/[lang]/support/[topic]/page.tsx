import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { SUPPORT_TOPICS } from "@/data/help";
import { localeMeta } from "@/lib/page-meta";
import { notFound } from "next/navigation";
import { FlatPage } from "@/components/layout/FlatPage";

const MENU = [
  { label: "შეკვეთის თვალყურის დევნება", href: "/support/order-tracking" },
  { label: "ხშირად დასმული კითხვები", href: "/support/faq" },
  { label: "დაბრუნება, გაცვლა და აწყობა", href: "/support/returns" },
  { label: "პერსონალურ მონაცემთა დაცვა", href: "/support/privacy" },
  { label: "მოხმარების პირობები", href: "/support/terms" },
];


type Params = { params: Promise<{ topic: string }> };

export function generateStaticParams() {
  return Object.keys(SUPPORT_TOPICS).map((topic) => ({ topic }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { topic } = await params;
  const entry = SUPPORT_TOPICS[topic];
  const t = await serverT();
  if (!entry) return { title: t("გვერდი ვერ მოიძებნა") };
  return localeMeta({ title: entry.title, path: `/support/${topic}` });
}

export default async function SupportPage({ params }: Params) {
  const { topic } = await params;
  const entry = SUPPORT_TOPICS[topic];
  if (!entry) notFound();
  const t = await serverT();

  return (
    <FlatPage
      title={t(entry.title)}
      menu={MENU}
      activeHref={`/support/${topic}`}
      trail={[{ label: t("მხარდაჭერა") }, { label: t(entry.title) }]}
    >
      <dl className="max-w-[760px] divide-y divide-line border-y border-line">
        {entry.blocks.map(([q, a]: [string, string]) => (
          <div key={q} className="py-5">
            <dt className="text-[15px] font-medium">{t(q)}</dt>
            <dd className="mt-2 text-[14px] font-light leading-7 text-black/70">{t(a)}</dd>
          </div>
        ))}
      </dl>
    </FlatPage>
  );
}
