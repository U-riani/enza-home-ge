import type { NextConfig } from "next";

/**
 * Search engines are kept out while the Enza Home brand assets on this
 * prototype are still awaiting written authorisation (see description/ASSETS.md).
 * Set ALLOW_INDEXING=true in the Vercel project's env vars to lift it — and
 * NEXT_PUBLIC_SITE_URL with it, or the header stays on. The rule is written
 * out here rather than imported because `next.config.ts` is loaded before the
 * app's module graph exists; `lib/indexing.ts` holds the same rule, tested,
 * and explains the day it was written.
 */
const allowIndexing =
  process.env.ALLOW_INDEXING === "true" &&
  /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+/i.test((process.env.NEXT_PUBLIC_SITE_URL ?? "").trim());

const nextConfig: NextConfig = {
  /**
   * Set by the Next.js security upgrade of 2026-11-18 (16.4.2 → 16.4.6).
   *
   * 16.4.2 carried two published advisories and the framework refused to
   * build until it was raised. Neither advisory reached this app — both are
   * about `use cache` / `unstable_cache`, which it does not use — but a
   * framework that stops its own build is not something to work around.
   */
  experimental: {
    agentUpgrade: "security",
    /**
     * The 404 for an address that matches no route at all.
     *
     * Required rather than chosen: since the language moved into the path
     * (`app/[lang]/layout.tsx`) there is no single root layout left to
     * compose a global 404 from, and Next's own documentation names this
     * exact case. It is still flagged experimental in 16.4.6.
     *
     * MEASURED, after trying it both ways on a production build: with this
     * ON, an address that matches no route — `/garbage`, `/de/products` —
     * comes back as our own 404 page, server-rendered, in Georgian. With it
     * OFF, that same address comes back as Next's bare error document with
     * nothing in the body. So it is on.
     *
     * It changes nothing about `notFound()` from inside the shop (a dead
     * product, a removed category): either way Next answers those with
     * `app/[lang]/not-found.tsx` in the right language and a 404 status —
     * see the note in that file for what it does and does not get.
     */
    globalNotFound: true,
  },
  /**
   * `erp-sync/` has its own package-lock.json (it needs a Postgres driver the
   * storefront must never carry), so Turbopack found two lockfiles and had to
   * guess which directory is the project root. Saying it outright removes the
   * guess — and the day it guesses `erp-sync/` the build breaks for reasons
   * that look nothing like this.
   */
  turbopack: { root: import.meta.dirname },
  images: {
    /**
     * The CDNs resize these images themselves, so the sources come straight
     * from them — see src/lib/image-loader.ts for which renditions each host
     * actually has. Nothing is served through Next's optimizer.
     */
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    /**
     * Widths a source set may offer. The small end matters: a product card on a
     * 375 px phone is about 343 px wide, and before these existed it was handed
     * a 2000 px photo.
     */
    deviceSizes: [360, 414, 640, 750, 828, 1080, 1200, 1920],
    imageSizes: [64, 96, 128, 192, 256, 384],
    remotePatterns: [
      // the owner's replaced editorial photographs, stored in Vercel Blob
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
      { protocol: "https", hostname: "akn-enza.a-cdn.akinoncloud.com" },
      /**
       * `be3232fe.cdn.akinoncloud.com` used to be listed here and was REMOVED
       * on 2026-12-02: it has gone NXDOMAIN (it is the host whose death took
       * the home page's world map with it — see `components/home/InWorld`),
       * no `product_images` row and no hand-set image points at it any more,
       * and nothing in `src` references it outside that comment. An allowlist
       * entry for a host that cannot resolve protects nothing and hides the
       * fact that the host is gone.
       */
      { protocol: "https", hostname: "4c469f.cdn.akinoncloud.com" },
      { protocol: "https", hostname: "p1-img-yatas.mncdn.com" },
      /**
       * The Enza-branded half of the same Yataş CDN.
       *
       * Found 2026-12-02 while sourcing the mattress photographs: the Turkish
       * site serves a model's gallery from `p1-img-enza.sm.mncdn.com` while
       * `p1-img-yatas.mncdn.com` carries the Yataş-branded renditions. The
       * custom loader already handles it — its pattern is any `*mncdn.com`
       * with `/mnresize/W/H/` — but an absolute external URL still has to be
       * listed here, so without this line every one of those photographs
       * would have been refused by `next/image` and the product would have
       * looked photoless after all the work of finding its picture.
       */
      { protocol: "https", hostname: "p1-img-enza.sm.mncdn.com" },
    ],
  },
  async redirects() {
    /**
     * Every address the shop ever had, pointed at its Georgian self.
     *
     * The language is in the path now (`/ka/...`, `/en/...`), so the
     * addresses this site has been serving all year — and the ones written
     * into the owner's notification e-mails, into `window.location.origin +
     * "/p/…"` and into anything already shared — would otherwise 404. They
     * are listed one by one rather than caught with `/:path*`, which would
     * also swallow `/api`, `/admin`, `/auth/callback`, `/robots.txt`,
     * `/sitemap.xml`, `/icon.png` and `/_next`, and would redirect `/ka`
     * onto itself for ever.
     *
     * Done here rather than in a proxy on purpose: a redirect in this file is
     * answered by the routing layer, so the 6,400 prerendered pages keep
     * being served without a function in front of them. The current
     * `middleware.ts` matches only `/admin`, `/account` and `/auth` for
     * exactly that reason.
     *
     * 307 and not 308: the shape of these addresses is a decision the owner
     * may still revisit before launch, and a permanent redirect is cached by
     * browsers for months. Nothing is indexed yet (`x-robots-tag: noindex`),
     * so there is no ranking to carry over.
     */
    const SECTIONS = [
      "products", "p", "search", "cart", "checkout", "wishlist", "account",
      "outlet", "fit-and-flex", "interior-design", "stores", "contact",
      "about", "blog", "campaigns", "support", "delivery-policy",
      "return-policy",
    ];
    return [
      // the catalogue moved from /c/* to /products/* — keep old links alive
      { source: "/c", destination: "/ka/products", permanent: true },
      { source: "/c/:path*", destination: "/ka/products", permanent: true },
      // the shop's front door
      { source: "/", destination: "/ka", permanent: false },
      ...SECTIONS.flatMap((section) => [
        { source: `/${section}`, destination: `/ka/${section}`, permanent: false },
        { source: `/${section}/:path*`, destination: `/ka/${section}/:path*`, permanent: false },
      ]),
    ];
  },
  async headers() {
    if (allowIndexing) return [];
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
