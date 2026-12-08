import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";
import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { BLOG_POSTS } from "@/data/site";
import { formatDate } from "@/lib/format";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ChevronRight } from "@/components/ui/Icons";

export const generateMetadata = metaFor({
  title: "ბლოგი — დეკორაციის იდეები და ავეჯის ტრენდები",
  description:
    "ენზა ჰოუმის ბლოგი: დეკორაციის იდეები, ავეჯის ტრენდები და ძილის კულტურა. პრაქტიკული რჩევები თქვენი სახლისთვის.",
  path: "/blog",
});

export default async function BlogPage() {
  const t = await serverT();
  return (
    <section className="eh-container pb-16">
      <Breadcrumb trail={[{ label: t("ბლოგი") }]} />
      <h1 className="eh-display pb-8 text-[27px] leading-9 lg:text-[36px]">{t("ენზა ბლოგი")}</h1>

      <ul className="divide-y divide-line border-t border-line">
        {BLOG_POSTS.map((post, i) => (
          <li key={post.slug} className="grid gap-6 py-8 md:grid-cols-[minmax(0,420px)_1fr]">
            <Link href={`/blog/${post.slug}`} className="group overflow-hidden">
              <img
                src={post.image}
                alt={t(post.title)}
                loading={i < 2 ? "eager" : "lazy"}
                className="aspect-[16/10] w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
              />
            </Link>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-enza-blue-deep">
                {t(post.tag)} · {formatDate(post.date, t)}
              </p>
              <h2 className="mt-2 text-[19px] font-medium leading-7 lg:text-[22px]">
                <Link href={`/blog/${post.slug}`} className="hover:text-enza-blue-deep">
                  {t(post.title)}
                </Link>
              </h2>
              <p className="eh-clamp-3 mt-3 text-[14px] font-light leading-6 text-black/70">
                {t(post.excerpt)}
              </p>
              <Link
                href={`/blog/${post.slug}`}
                className="mt-4 inline-flex items-center gap-1 text-[12px] font-semibold uppercase tracking-[0.04em] hover:text-enza-blue-deep"
              >
                {t("სრულად წაკითხვა")} <ChevronRight size={15} />
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
