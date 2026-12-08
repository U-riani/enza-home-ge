import type { MetadataRoute } from "next";
import { getCatalogue } from "@/lib/catalogue";
import { categoryTree, routesIn } from "@/lib/taxonomy";
import { BLOG_POSTS, CAMPAIGNS } from "@/data/site";
import { ABOUT_SECTIONS, SUPPORT_TOPICS } from "@/data/help";
import { SITE_URL } from "@/lib/site-url";
import { LOCALES, withLocale } from "@/lib/locale";

// one address for the canonical links, the sitemap, the robots file and the
// owner's emails; see `site-url.ts` for why it is not a constant
const BASE = SITE_URL;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const stat = [
    "", "/products", "/about", "/return-policy", "/delivery-policy",
    "/contact", "/stores", "/blog", "/campaigns", "/interior-design",
    "/outlet", "/fit-and-flex",
  ];
  const paths: { path: string; priority: number }[] = [
    ...stat.map((p) => ({ path: p, priority: p === "" ? 1 : 0.8 })),
    // the owner's categories as they are now (0031), so a category created or
    // removed in the panel is in the next sitemap without a deploy
    ...routesIn(await categoryTree())
      .filter((s: string[]) => s.length > 0)
      .map((s: string[]) => ({ path: `/products/${s.join("/")}`, priority: 0.8 })),
    ...(await getCatalogue()).map((p) => ({ path: `/p/${p.id}`, priority: 0.6 })),
    ...BLOG_POSTS.map((p) => ({ path: `/blog/${p.slug}`, priority: 0.4 })),
    ...CAMPAIGNS.map((c) => ({ path: `/campaigns/${c.slug}`, priority: 0.4 })),
    // these two were missing: real prerendered pages, linked from the footer
    // and the about menu, that no crawler was ever told about
    ...Object.keys(ABOUT_SECTIONS).map((s) => ({ path: `/about/${s}`, priority: 0.3 })),
    ...Object.keys(SUPPORT_TOPICS).map((t) => ({ path: `/support/${t}`, priority: 0.3 })),
  ];

  /**
   * Every page, twice — once per language, each naming the other (2026-11-19).
   *
   * A crawler has no other way to know that `/ka/p/netha-1036660` and
   * `/en/p/netha-1036660` are one product in two languages rather than two
   * products competing for the same place. `alternates.languages` is that
   * statement, and it has to be on BOTH entries: a pair that only points one
   * way is read as a guess.
   */
  return paths.flatMap(({ path, priority }) =>
    LOCALES.map((locale) => ({
      url: `${BASE}${withLocale(locale, path || "/")}`,
      priority,
      alternates: {
        languages: Object.fromEntries(
          LOCALES.map((other) => [other, `${BASE}${withLocale(other, path || "/")}`]),
        ),
      },
    })),
  );
}
