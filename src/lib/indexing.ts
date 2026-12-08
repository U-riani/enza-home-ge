/**
 * Whether search engines may index this site — and the rule that stops the
 * one mistake on this project that cannot be taken back.
 *
 * 🔴 WHY THIS IS A FUNCTION AND NOT `process.env.ALLOW_INDEXING === "true"`.
 * On 2026-10-30 `enzahome.ge` was attached to the Vercel project before its
 * DNS existed. Vercel then reports it as the production URL, `site-url.ts`
 * correctly prefers it, and every canonical link plus all 3,299 sitemap URLs
 * began naming a host that answers **SERVFAIL** on every public resolver. The
 * shop was fine; the addresses it published were not.
 *
 * Nothing was lost only because indexing happened to be off. Had the two
 * switches been thrown in the other order — a documented instruction that
 * lived in a comment and in my own head — the whole catalogue would have been
 * handed to Google under an address that does not exist, and getting that back
 * takes weeks.
 *
 * So the order is no longer a thing to remember. Indexing requires an address
 * a person has confirmed: `NEXT_PUBLIC_SITE_URL`. Vercel's own production URL
 * is not enough, because that is exactly what an unfinished domain sets.
 */

export type IndexingVerdict =
  | { allowed: true }
  | { allowed: false; reason: "switched-off" | "no-confirmed-address" };

export function indexingVerdict(env: {
  ALLOW_INDEXING?: string;
  NEXT_PUBLIC_SITE_URL?: string;
}): IndexingVerdict {
  if (env.ALLOW_INDEXING !== "true") return { allowed: false, reason: "switched-off" };
  const site = (env.NEXT_PUBLIC_SITE_URL ?? "").trim();
  // a blank value, or a leftover like "https://" with nothing after it
  if (!/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(site)) {
    return { allowed: false, reason: "no-confirmed-address" };
  }
  return { allowed: true };
}

/** The plain answer, for the places that only need yes or no. */
export function indexingAllowed(env: {
  ALLOW_INDEXING?: string;
  NEXT_PUBLIC_SITE_URL?: string;
} = process.env as Record<string, string>): boolean {
  return indexingVerdict(env).allowed;
}
