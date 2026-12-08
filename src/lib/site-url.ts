/**
 * The one address this site calls itself.
 *
 * WHY THIS EXISTS. The address was written out in four places and two of them
 * disagreed: the canonical link, the sitemap and the robots file all claimed
 * `https://enzahome.ge`, while the links in the owner's notification emails
 * used the Vercel host. On 2026-10-21 `enzahome.ge` had **no DNS at all**
 * (SERVFAIL), so every page served was telling a crawler "my real address is
 * somewhere that does not exist". Nothing broke, only because `robots.ts`
 * still disallows everything (see description/ASSETS.md) — but the day `ALLOW_INDEXING`
 * is switched on, a canonical to a dead host would quietly cost the whole
 * catalogue its place in search.
 *
 * So the address is a DECISION, not a constant:
 *
 *   1. `NEXT_PUBLIC_SITE_URL` — set this the moment the real domain serves
 *      the site, and the canonical, the sitemap, the robots file and the
 *      emails all follow in one step;
 *   2. otherwise the host Vercel actually serves this deployment from, which
 *      is always reachable and therefore always a safe thing to claim;
 *   3. otherwise localhost, for a development machine.
 *
 * A default that does not resolve is the bug this replaces, so there is no
 * hard-coded domain here at all.
 */

/** Normalises what an environment gives us into an absolute origin. */
export function resolveSiteUrl(env: {
  NEXT_PUBLIC_SITE_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_URL?: string;
  PORT?: string;
}): string {
  const explicit = (env.NEXT_PUBLIC_SITE_URL ?? "").trim();
  if (explicit) return withScheme(explicit).replace(/\/+$/, "");

  // Vercel gives the project's stable production host, and the per-deployment
  // host as a fallback. Both are served by this very deployment.
  const vercel = (env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL || "").trim();
  if (vercel) return withScheme(vercel).replace(/\/+$/, "");

  return `http://localhost:${env.PORT || "3200"}`;
}

function withScheme(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/** The address this process should use. */
export const SITE_URL = resolveSiteUrl(process.env as Record<string, string>);
