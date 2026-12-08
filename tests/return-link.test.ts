import { returnToken, returnTokenValid } from "@/lib/payments/return-link";

const KEY = "test-secret-for-signing-only";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * 🔴 WHY THE RETURN LINK IS SIGNED. Order numbers come from a counter
 * („ENZ-10042"), so `/checkout/done?order=…` with no token would be a way to
 * walk through every order in the shop and read its total. And the bank's own
 * `?r=success` cannot be trusted either — a customer can type it.
 */
const t = returnToken("ENZ-10042", KEY)!;
check("a token is issued for an order", typeof t === "string" && t.length === 32, true);
check("the same order always gets the same token (the link must survive a retry)",
  returnToken("ENZ-10042", KEY), t);
check("a different order gets a different token", returnToken("ENZ-10043", KEY) === t, false);

check("the right token opens the right order", returnTokenValid("ENZ-10042", t, KEY), true);
check("…and not the next one along", returnTokenValid("ENZ-10043", t, KEY), false);
check("no token opens nothing", returnTokenValid("ENZ-10042", null, KEY), false);
check("…nor an empty one", returnTokenValid("ENZ-10042", "", KEY), false);
check("…nor a truncated one", returnTokenValid("ENZ-10042", t.slice(0, 31), KEY), false);
check("…nor one with a character changed",
  returnTokenValid("ENZ-10042", (t[0] === "A" ? "B" : "A") + t.slice(1), KEY), false);

/**
 * With no key there are no links at all, rather than links signed with "".
 * Rotating the bank key invalidates outstanding links — the correct direction
 * to fail, since those links are only useful while that gateway is live.
 */
check("no key means no token", returnToken("ENZ-10042", ""), null);
check("…and nothing verifies against one", returnTokenValid("ENZ-10042", t, ""), false);
check("…not even the right-looking token", returnTokenValid("ENZ-10042", t, "   ".trim()), false);

/** A different key cannot validate another deployment's links. */
check("a token from another key is refused",
  returnTokenValid("ENZ-10042", returnToken("ENZ-10042", "other-key")!, KEY), false);

console.log(`return-link: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
