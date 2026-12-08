/**
 * Picks the smallest rendition of a product photo that still covers the box it
 * is drawn in.
 *
 * Next's own optimizer is not used — these are third-party CDN images and both
 * CDNs already resize. What they do NOT do is agree:
 *
 *   • `p1-img-yatas.mncdn.com` resizes to any width through `/mnresize/W/H/`
 *     and returns WebP. The catalogue stores every one of those URLs at
 *     2000x3000 — 338 KB — which is what a phone was downloading for a card
 *     416 px wide. At 414 px the same photo is 28 KB.
 *
 *   • The Akinon hosts only serve the two renditions that were generated for
 *     them, `_size738x500` (≈30 KB) and `_size1684x950` (≈95 KB). Asking for
 *     any other size does not fail — it quietly returns the FULL-SIZE original,
 *     328 KB and up. So this loader never invents a size for them; it snaps to
 *     one of the two that exist. Measured before it was written, because a
 *     200 response is not the same as a correct one.
 *
 *   • `/cms/` images (the editorial banners) have no renditions at all: every
 *     suffix returns the original. They are left exactly as they are.
 *
 * Anything this loader does not recognise — local files, a future host — comes
 * back unchanged, so an unknown URL degrades to today's behaviour rather than
 * to a broken one.
 */

type LoaderArgs = { src: string; width: number; quality?: number };

/** `https://…mncdn.com/mnresize/<w>/<h>/<file>` */
const MNCDN = /^(https?:\/\/[^/]+mncdn\.com)\/mnresize\/(\d+)\/(\d+)\/(.+)$/;

/** The only two renditions the Akinon product CDNs actually generate. */
const AKINON_CARD = "_size738x500";
const AKINON_FULL = "_size1684x950";
const AKINON_RENDITION = /_size\d+x\d+(?=\.\w+(?:\?|$))/;

/** Above this width the large Akinon rendition is worth its extra ~65 KB. */
const AKINON_SWITCH = 900;

/** The stored mncdn width; asking for more would upscale for nothing. */
const MNCDN_MAX = 2000;

export default function cdnLoader({ src, width }: LoaderArgs): string {
  const mn = MNCDN.exec(src);
  if (mn) {
    const [, origin, w, h, file] = mn;
    const target = Math.min(Math.max(width, 120), MNCDN_MAX);
    // keep the stored aspect ratio so the crop is identical, only smaller
    const height = Math.round((target * Number(h)) / Number(w));
    return `${origin}/mnresize/${target}/${height}/${file}`;
  }

  if (src.includes("akinoncloud.com")) {
    // editorial images have no renditions; touching them serves the original
    if (src.includes("/cms/")) return src;
    const rendition = width <= AKINON_SWITCH ? AKINON_CARD : AKINON_FULL;
    return AKINON_RENDITION.test(src)
      ? src.replace(AKINON_RENDITION, rendition)
      : src.replace(/(\.\w+)(\?|$)/, `${rendition}$1$2`);
  }

  return src;
}
