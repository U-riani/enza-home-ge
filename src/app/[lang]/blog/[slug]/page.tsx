import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { localeMeta } from "@/lib/page-meta";
import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { notFound } from "next/navigation";
import { BLOG_POSTS } from "@/data/site";
import { formatDate } from "@/lib/format";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return BLOG_POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const t = await serverT();
  const { slug } = await params;
  const post = BLOG_POSTS.find((p) => p.slug === slug);
  if (!post) return { title: t("სტატია ვერ მოიძებნა") };
  return localeMeta({
    title: post.title,
    description: post.excerpt.slice(0, 160),
    path: `/blog/${post.slug}`,
    images: [post.image],
  });
}

export default async function BlogPostPage({ params }: Params) {
  const t = await serverT();
  const { slug } = await params;
  const post = BLOG_POSTS.find((p) => p.slug === slug);
  if (!post) notFound();
  const others = BLOG_POSTS.filter((p) => p.slug !== slug).slice(0, 3);

  return (
    <article className="pb-16">
      <div className="eh-container">
        <Breadcrumb trail={[{ label: t("ბლოგი"), href: "/blog" }, { label: post.title }]} />
      </div>

      <div className="eh-container max-w-[820px]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-enza-blue-deep">
          {t(post.tag)} · {formatDate(post.date, t)}
        </p>
        <h1 className="eh-display mt-3 text-[27px] leading-9 lg:text-[38px] lg:leading-[46px]">
          {t(post.title)}
        </h1>
      </div>

      <div className="eh-container my-8 max-w-[980px]">
        <img src={post.image} alt={t(post.title)} className="aspect-[16/9] w-full object-cover" />
      </div>

      <div className="eh-container max-w-[720px]">
        <p className="text-[16px] font-light leading-8 text-black/80">{t(post.excerpt)}</p>
        {post.body.map((p, i) => (
          <p key={i} className="mt-5 text-[15px] font-light leading-8 text-black/75">
            {p}
          </p>
        ))}
      </div>

      <div className="eh-container mt-14 max-w-[980px]">
        <h2 className="eh-display mb-6 text-[21px]">{t("სხვა სტატიები")}</h2>
        <div className="grid gap-6 sm:grid-cols-3">
          {others.map((o) => (
            <Link key={o.slug} href={`/blog/${o.slug}`} className="group">
              <img
                src={o.image}
                alt={t(o.title)}
                loading="lazy"
                className="aspect-[16/10] w-full object-cover"
              />
              <h3 className="eh-clamp-2 mt-3 text-[14px] font-medium leading-5 group-hover:text-enza-blue-deep">
                {t(o.title)}
              </h3>
            </Link>
          ))}
        </div>
      </div>
    </article>
  );
}
