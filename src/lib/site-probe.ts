import "server-only";
import { SITE_URL } from "@/lib/site-url";

/**
 * Does the address this site calls itself actually answer?
 *
 * 🔴 THE ASSUMPTION THIS REPLACES. `site-url.ts` says the Vercel host is
 * "always reachable and therefore always a safe thing to claim". That stopped
 * being true the day a custom domain was attached to the project: Vercel then
 * reports it as the production URL, and `enzahome.ge` has no DNS at all
 * (SERVFAIL on 8.8.8.8 and 1.1.1.1). So the deployment was calling itself an
 * address nothing can reach — in its canonical, in all 3,310 sitemap entries,
 * in the links in the owner's order e-mails, and, once card payment was built,
 * in the `callback_url` the bank is told to use and the page a customer is
 * sent back to after paying.
 *
 * None of that fails loudly. A readiness screen that only asks „is
 * NEXT_PUBLIC_SITE_URL set" would have reported this as merely waiting.
 */

export type SiteProbe = "ok" | "unreachable" | "refused";

export async function probeSiteUrl(): Promise<SiteProbe> {
  try {
    const res = await fetch(SITE_URL, {
      method: "HEAD",
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(8_000),
    });
    // any answer at all means the name resolves and something is serving it;
    // a redirect is an answer, and so is a 404
    return res.status > 0 ? "ok" : "refused";
  } catch {
    // DNS failure, TLS failure, connection refused — the name is not usable
    return "unreachable";
  }
}
