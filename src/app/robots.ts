import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-url";
import { indexingAllowed } from "@/lib/indexing";

/**
 * While the prototype's brand assets are unauthorised (see ASSETS.md) the whole
 * site is disallowed. `ALLOW_INDEXING=true` lifts it — but only together with
 * a confirmed `NEXT_PUBLIC_SITE_URL`, because the sitemap below would
 * otherwise hand a crawler 3,299 URLs on whatever host Vercel happens to
 * report. See `lib/indexing.ts` for the day that nearly happened.
 */
export default function robots(): MetadataRoute.Robots {
  if (!indexingAllowed()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/cart", "/account", "/search"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
