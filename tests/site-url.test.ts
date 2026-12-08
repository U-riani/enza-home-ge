import { resolveSiteUrl } from "@/lib/site-url";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * The address the site calls itself was written out four times and two of
 * them disagreed: the canonical, the sitemap and the robots file all claimed
 * `https://enzahome.ge` — a domain that had NO DNS on 2026-10-21 — while the
 * owner's notification emails used the Vercel host. A canonical pointing at a
 * host that does not exist costs a catalogue its place in search the moment
 * indexing is switched on.
 */
check("an explicit address wins",
  resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://enzahome.ge", VERCEL_URL: "x.vercel.app" }),
  "https://enzahome.ge");
check("…and is given a scheme if it has none",
  resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "enzahome.ge" }), "https://enzahome.ge");
check("…and loses a trailing slash, so `${SITE}/p/x` is not `//p/x`",
  resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://enzahome.ge/" }), "https://enzahome.ge");
check("…and an empty value does not count as a decision",
  resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "   ", VERCEL_PROJECT_PRODUCTION_URL: "shop.vercel.app" }),
  "https://shop.vercel.app");

// the fallback has to be a host that actually serves this deployment —
// that is the whole point
check("without one, the project's own production host",
  resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "enza-home-ge.vercel.app" }),
  "https://enza-home-ge.vercel.app");
check("…then the per-deployment host",
  resolveSiteUrl({ VERCEL_URL: "enza-home-abc123.vercel.app" }),
  "https://enza-home-abc123.vercel.app");
check("the production host is preferred over the deployment one",
  resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "a.vercel.app", VERCEL_URL: "b.vercel.app" }),
  "https://a.vercel.app");
check("and a development machine gets its own port",
  resolveSiteUrl({ PORT: "3200" }), "http://localhost:3200");
check("…defaulting to the port this project uses",
  resolveSiteUrl({}), "http://localhost:3200");

// NOTHING may be hard-coded: a domain nobody checks is how this started
check("no site URL is written into the resolver itself",
  /enzahome\.ge|vercel\.app/.test(resolveSiteUrl({})), false);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
