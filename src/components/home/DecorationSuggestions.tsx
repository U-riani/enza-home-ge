import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { serverT } from "@/lib/locale-server";
import { DECORATION } from "@/data/home";
import { BLOG_POSTS } from "@/data/site";

/**
 * `decoration-suggestions` — measured on the reference at 1440:
 *   section    padding 44px 0 30px, with a 1440x304 tinted band at the foot
 *   wrapper    padding 0 80px, 534 tall, two 640 halves
 *   left       a 174px rail (21px/100 title over 60x60 blog thumbnails)
 *              beside a 450x521 image that starts at x=254
 *   right      a staggered column: image 450x365 at +95, an 18px/300 caption
 *              at +188 and a 45x188 button at +226
 *
 * Those figures are expressed below as shares of the half (174/640 = 27.19%,
 * 450/640 = 70.31%, 95/640 = 14.84%, 188/640 = 29.38%, 226/640 = 35.31%) so the
 * block reproduces the reference exactly at 1440 and still fits at 1024, where
 * fixed pixels would have needed 1360px and scrolled the page sideways.
 */
export async function DecorationSuggestions() {
  const t = await serverT();
  const posts = BLOG_POSTS.slice(0, 4);

  return (
    <section className="relative pb-8 pt-8 lg:pb-[30px] lg:pt-[44px]" aria-label={t(DECORATION.title)}>
      <div className="absolute inset-x-0 bottom-0 h-[304px] bg-surface" aria-hidden />

      <div className="relative lg:px-20">
        <div className="eh-container lg:mx-0 lg:flex lg:max-w-none lg:px-0">
          {/* left half */}
          <div className="lg:flex lg:h-[534px] lg:w-1/2">
            <div className="flex items-center justify-between lg:h-full lg:w-[27.19%] lg:flex-col lg:items-start lg:justify-start lg:pr-6">
              <h2 className="eh-display text-[21px] leading-[21px]">{t(DECORATION.title)}</h2>
              <ul className="hidden lg:mt-auto lg:flex lg:flex-col lg:gap-4">
                {posts.map((p) => (
                  <li key={p.slug}>
                    <Link href={`/blog/${p.slug}`} title={t(p.title)}>
                      <img
                        src={p.image}
                        alt={t(p.title)}
                        loading="lazy"
                        width={60}
                        height={60}
                        className="h-[60px] w-[60px] rounded-full object-cover"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <picture className="mt-5 block lg:mt-0 lg:w-[70.31%] lg:self-end">
              <source media="(min-width: 1024px)" srcSet={DECORATION.left} />
              <img
                src={DECORATION.leftMobile}
                alt={t(DECORATION.caption)}
                loading="lazy"
                width={450}
                height={521}
                className="aspect-[450/521] w-full object-cover"
              />
            </picture>
          </div>

          {/* right half — progressively indented, as on the reference */}
          <div className="mt-8 lg:mt-0 lg:h-[534px] lg:w-1/2">
            <picture className="block lg:ml-[14.84%] lg:w-[70.31%]">
              <source media="(min-width: 1024px)" srcSet={DECORATION.right} />
              <img
                src={DECORATION.rightMobile}
                alt={t(DECORATION.caption)}
                loading="lazy"
                width={450}
                height={365}
                className="aspect-[450/365] w-full object-cover"
              />
            </picture>
            <p className="mt-5 text-[16px] font-light leading-7 lg:ml-[29.38%] lg:mt-[56px] lg:text-[18px]">
              {t(DECORATION.caption)}
            </p>
            <Link
              href={DECORATION.href}
              className="eh-btn eh-btn--outlined mt-4 lg:ml-[35.31%] lg:mt-[15px]"
            >
              {t(DECORATION.cta)}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
