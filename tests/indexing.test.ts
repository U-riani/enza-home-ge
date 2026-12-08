import { indexingAllowed, indexingVerdict } from "@/lib/indexing";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * 🔴 THE REAL EVENT THIS ENCODES: `enzahome.ge` was attached to the Vercel
 * project before its DNS existed, so Vercel reported it as the production URL
 * and every canonical link plus all 3,299 sitemap URLs named a host answering
 * SERVFAIL. Nothing was lost only because indexing happened to be off — an
 * order of operations that lived in a comment.
 */
check("indexing stays off until it is switched on",
  indexingVerdict({ NEXT_PUBLIC_SITE_URL: "https://enzahome.ge" }),
  { allowed: false, reason: "switched-off" });
check("…and the switch alone is NOT enough",
  indexingVerdict({ ALLOW_INDEXING: "true" }),
  { allowed: false, reason: "no-confirmed-address" });
check("…which is exactly the state an unfinished domain leaves behind",
  indexingVerdict({ ALLOW_INDEXING: "true", NEXT_PUBLIC_SITE_URL: "" }).allowed, false);
check("both together open the site",
  indexingVerdict({ ALLOW_INDEXING: "true", NEXT_PUBLIC_SITE_URL: "https://enzahome.ge" }),
  { allowed: true });
check("…a bare host counts as an address",
  indexingAllowed({ ALLOW_INDEXING: "true", NEXT_PUBLIC_SITE_URL: "enzahome.ge" }), true);
check("…but a leftover scheme with nothing after it does not",
  indexingAllowed({ ALLOW_INDEXING: "true", NEXT_PUBLIC_SITE_URL: "https://" }), false);
check("…nor does a word that is not a host",
  indexingAllowed({ ALLOW_INDEXING: "true", NEXT_PUBLIC_SITE_URL: "localhost" }), false);
check("anything other than the exact string \"true\" leaves it closed",
  [indexingAllowed({ ALLOW_INDEXING: "1", NEXT_PUBLIC_SITE_URL: "x.ge" }),
   indexingAllowed({ ALLOW_INDEXING: "TRUE", NEXT_PUBLIC_SITE_URL: "x.ge" })],
  [false, false]);

console.log(`indexing: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
