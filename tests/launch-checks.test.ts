import { launchChecks, launchSummary, type LaunchSnapshot } from "@/lib/launch-checks";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const READY: LaunchSnapshot = {
  database: "ok", erp: true, blob: true, email: true, sms: true, cronSecret: true,
  card: "live",
  siteUrl: "https://enzahome.ge", servedFrom: "enza-home-ge-five.vercel.app",
  indexing: true,
  priced: { withPrice: 1159, visible: 3204 },
  stock: { state: "ok", detail: "ღამით განახლდა" },
};
const state = (s: LaunchSnapshot, id: string) =>
  launchChecks(s).find((c) => c.id === id)?.state;

check("a fully configured shop has nothing blocking",
  launchSummary(launchChecks(READY)).blocking, 0);

// ---- what counts as blocking ----------------------------------------
check("no database key stops everything",
  state({ ...READY, database: "missing" }, "database"), "blocking");
/**
 * 🔴 The state this screen exists for: a key that is PRESENT and rejected.
 * Every admin screen then shows an empty list, which reads as a quiet shop
 * rather than a broken one — measured against a stale key answering 401.
 */
check("a key that is set but refused is just as blocking",
  state({ ...READY, database: "unreadable" }, "database"), "blocking");
check("…and says the key may have changed, not that it is missing",
  launchChecks({ ...READY, database: "unreadable" }).find((c) => c.id === "database")?.action,
  "გადაამოწმეთ SUPABASE_SERVICE_ROLE_KEY (შესაძლოა შეიცვალა)");
check("no ERP connection means the stock cannot move",
  state({ ...READY, erp: false }, "erp"), "blocking");
check("no cron secret means the nightly job refuses to run",
  state({ ...READY, cronSecret: false }, "cron"), "blocking");
/** An order that nobody is told about is an order nobody ships. */
check("no e-mail key is blocking, because nobody hears about an order",
  state({ ...READY, email: false }, "email"), "blocking");

/**
 * 🔴 THE FAILURE THIS SITE HAS ALREADY HAD: the key was set, the sending
 * domain was not verified, and Resend answered 403 to EVERY notification for
 * months — requests included. „The key is set" was true the whole time, so a
 * screen that checks the environment reports a dead inbox as green.
 */
check("a key Resend refuses is blocking, however set it is",
  state({ ...READY, email: true, emailGateway: { state: "refused", detail: "401 invalid api key" } }, "email"),
  "blocking");
check("…and shows Resend's own words",
  launchChecks({ ...READY, email: true, emailGateway: { state: "refused", detail: "401 invalid api key" } })
    .find((c) => c.id === "email")?.detail?.includes("401"), true);
/**
 * Mail from a generic address DOES arrive — it just arrives in spam. Not
 * blocking, but it must not read as finished either.
 */
check("a working key with an unverified sender is not green",
  state({ ...READY, email: true, emailGateway: {
    state: "ok", senderVerified: false, sender: "Enza Home <onboarding@resend.dev>", verified: [] } }, "email"),
  "waiting");
check("…and it names the address the mail actually leaves from",
  launchChecks({ ...READY, email: true, emailGateway: {
    state: "ok", senderVerified: false, sender: "Enza Home <onboarding@resend.dev>", verified: [] } })
    .find((c) => c.id === "email")?.detail?.includes("onboarding@resend.dev"), true);
check("a verified sender is green",
  state({ ...READY, email: true, emailGateway: {
    state: "ok", senderVerified: true, sender: "Enza Home <info@enzahome.ge>", verified: ["enzahome.ge"] } }, "email"),
  "ok");
check("not having asked Resend is not a failure",
  state({ ...READY, email: true, emailGateway: undefined }, "email"), "ok");

// ---- what is not --------------------------------------------------
check("no SMS only means phone verification stays off",
  state({ ...READY, sms: false }, "sms"), "optional");
check("…and it names the variable to set, not a generic one",
  launchChecks({ ...READY, sms: false, smsAction: "Vercel → SENDER_NAME" })
    .find((c) => c.id === "sms")?.action, "Vercel → SENDER_NAME");

/**
 * 🔴 THE FLIP THIS CHECK EXISTS FOR. A resolvable gateway switches `phoneGate`
 * on. So „configured but refusing" is not a milder version of „not configured"
 * — it demands verification and cannot deliver it, which closes the checkout
 * for every signed-in customer. The same id must therefore be able to read
 * optional OR blocking.
 */
check("a gateway that refuses the key is blocking, not optional",
  state({ ...READY, sms: true, smsGateway: { state: "refused", reason: "code 101" } }, "sms"),
  "blocking");
check("…and an empty balance likewise — a code that cannot be paid for is not sent",
  state({ ...READY, sms: true, smsGateway: { state: "ok", balance: 0 } }, "sms"), "blocking");
check("a gateway with credit is ok, and says how much",
  launchChecks({ ...READY, sms: true, smsGateway: { state: "ok", balance: 412 } })
    .find((c) => c.id === "sms")?.detail?.includes("412"), true);
check("a gateway that did not answer does not claim a balance it never read",
  launchChecks({ ...READY, sms: true, smsGateway: { state: "unknown" } })
    .find((c) => c.id === "sms")?.detail?.includes("ვერ შემოწმდა"), true);
check("…and a refusal is never reported as merely optional",
  launchChecks({ ...READY, sms: true, smsGateway: { state: "refused", reason: "code 102" } })
    .find((c) => c.id === "sms")?.detail?.includes("code 102"), true);
/**
 * 🔴 CARD PAYMENT FLIPS THE SAME WAY SMS DOES. „Keys present, switch off" is
 * the correct state while the sandbox is being tested, so it must not read as
 * a gap — and „switch on, no keys" must not read as working.
 */
check("no card gateway at all is optional — the shop takes cash",
  state({ ...READY, card: "absent" }, "card"), "optional");
check("keys set with the switch off is waiting, not missing",
  state({ ...READY, card: "ready-to-test" }, "card"), "waiting");
check("…and it says that this is deliberate",
  launchChecks({ ...READY, card: "ready-to-test" }).find((c) => c.id === "card")?.detail
    ?.includes("ასე უნდა იყოს"), true);
/**
 * 🔴 THE FIRST PRODUCTION PROBE OF THIS INTEGRATION CAME BACK REFUSED: the
 * keys were set and BoG rejected them. A screen that showed only „keys
 * present" reported that as ready to test, which is the one thing it must not
 * do — sandbox testing cannot even begin.
 */
check("keys the bank rejects are never reported as ready to test",
  state({ ...READY, card: "ready-to-test", cardGateway: { state: "refused", detail: "401" } }, "card"),
  "waiting");
check("…and the bank's own reason is shown, not a generic message",
  launchChecks({ ...READY, card: "ready-to-test", cardGateway: { state: "refused", detail: "BOG_AUTH_REFUSED — 401" } })
    .find((c) => c.id === "card")?.detail?.includes("401"), true);
check("rejected keys with the switch ON is blocking — a card button reaching nothing",
  state({ ...READY, card: "live", cardGateway: { state: "refused", detail: "401" } }, "card"),
  "blocking");
check("a bank we cannot reach is not a verdict on the keys",
  state({ ...READY, card: "ready-to-test", cardGateway: { state: "unreachable" } }, "card"), "waiting");
check("keys the bank ACCEPTED say so",
  launchChecks({ ...READY, card: "ready-to-test", cardGateway: { state: "ok" } })
    .find((c) => c.id === "card")?.detail?.includes("მიიღო"), true);
check("with no keys at all the bank is not consulted or blamed",
  state({ ...READY, card: "absent", cardGateway: { state: "refused", detail: "x" } }, "card"), "optional");

// ---- which bank, and whether it is the real one ---------------------
/**
 * 🔴 THE ONE PAYMENT FAILURE THAT LOOKS LIKE SUCCESS. A shop taking orders
 * while pointed at `*-sandbox.bog.ge` accepts the card, prints the receipt and
 * marks the order PAID — and no money exists. Keys accepted, token issued,
 * callback verified: nothing else on this screen can notice, because only the
 * hostname differs. So it outranks every other payment row, including a
 * refusal.
 */
check("card payment ON against the sandbox is blocking",
  state({ ...READY, card: "live", cardGateway: { state: "ok" },
          cardEnvironment: { environment: "sandbox", recognised: true, raw: "sandbox" } }, "card"),
  "blocking");
check("…and says the money will not move, not that something is misconfigured",
  launchChecks({ ...READY, card: "live", cardGateway: { state: "ok" },
                 cardEnvironment: { environment: "sandbox", recognised: true, raw: "sandbox" } })
    .find((c) => c.id === "card")?.detail?.includes("თანხა არ ჩამოიჭრება"), true);
/** Sandbox while the switch is OFF is the correct state during testing. */
check("the sandbox with payment off is not blocking — that is how you test",
  state({ ...READY, card: "ready-to-test", cardGateway: { state: "ok" },
          cardEnvironment: { environment: "sandbox", recognised: true, raw: "sandbox" } }, "card"),
  "waiting");
check("live hosts with payment on stay ok",
  state({ ...READY, card: "live", cardGateway: { state: "ok" },
          cardEnvironment: { environment: "live", recognised: true, raw: "" } }, "card"),
  "ok");
/**
 * A typo falls back to live hosts, which is safe, but a screen that showed it
 * as a correct live setup is how `BOG_ENVIRONMENT=snadbox` survives a launch.
 */
check("an unrecognised BOG_ENVIRONMENT is never silently fine",
  state({ ...READY, card: "live", cardGateway: { state: "ok" },
          cardEnvironment: { environment: "live", recognised: false, raw: "snadbox" } }, "card"),
  "blocking");
check("…and prints the word that was actually set",
  launchChecks({ ...READY, card: "ready-to-test",
                 cardEnvironment: { environment: "live", recognised: false, raw: "snadbox" } })
    .find((c) => c.id === "card")?.detail?.includes("snadbox"), true);
/** The refusal row must now name the host it asked, or the lost day repeats. */
check("a refusal names the environment that refused",
  launchChecks({ ...READY, card: "ready-to-test",
                 cardGateway: { state: "refused", detail: "401 @oauth2.bog.ge" },
                 cardEnvironment: { environment: "live", recognised: true, raw: "" } })
    .find((c) => c.id === "card")?.action?.includes("live"), true);

check("the switch on with no keys is BLOCKING — a card button that cannot pay",
  state({ ...READY, card: "misconfigured" }, "card"), "blocking");
check("…and names both variables to fix it",
  launchChecks({ ...READY, card: "misconfigured" }).find((c) => c.id === "card")?.action
    ?.includes("BOG_PUBLIC_KEY"), true);

check("no blob store only means the original banners stay",
  state({ ...READY, blob: false }, "blob"), "optional");
/**
 * The owners fill prices in gradually and an unpriced product says so
 * honestly, so this is progress — not a fault to fix before opening.
 */
check("unpriced products are progress, never a blocker",
  state({ ...READY, priced: { withPrice: 3, visible: 3204 } }, "prices"), "optional");
check("…even with no prices at all",
  state({ ...READY, priced: { withPrice: 0, visible: 3204 } }, "prices"), "optional");

// ---- the launch switches, and the order they must be thrown in ------
const PRE: LaunchSnapshot = { ...READY, siteUrl: null, indexing: false };
check("before launch, a closed shop is the CORRECT state, not a failure",
  state(PRE, "indexing"), "waiting");
check("…and so is the address still being the Vercel host",
  state(PRE, "site-url"), "waiting");
/**
 * 🔴 The one mistake on this screen that cannot be taken back: indexing on
 * while the canonical still names the Vercel host tells every search engine
 * that the shop lives there.
 */
check("indexing switched on BEFORE the address is blocking",
  state({ ...PRE, indexing: true }, "indexing"), "blocking");
check("…and says which switch to throw first",
  launchChecks({ ...PRE, indexing: true }).find((c) => c.id === "indexing")?.action,
  "ჯერ NEXT_PUBLIC_SITE_URL, მერე ALLOW_INDEXING");

// ---- the nightly sync ------------------------------------------------
check("a sync that never ran is waiting, not broken",
  state({ ...READY, stock: { state: "never", detail: "ჯერ არ გაშვებულა" } }, "stock"), "waiting");
check("a failed sync is blocking", 
  state({ ...READY, stock: { state: "failed", detail: "ბოლო გაშვება ჩავარდა" } }, "stock"), "blocking");
check("a screen with nothing to say about stock simply does not say it",
  launchChecks({ ...READY, stock: null }).some((c) => c.id === "stock"), false);

/**
 * 🔴 FOUND IN PRODUCTION, 2026-11-03, while the BoG keys were being debugged.
 * `enzahome.ge` had been attached to the Vercel project, so it became the
 * production URL — and it has no DNS at all. The deployment was calling itself
 * an address nothing can reach: canonical, all 3,310 sitemap entries, the
 * links in the owner's order e-mails, and the `callback_url` the bank is told
 * to deliver to. The screen said „waiting", which is how it stayed invisible.
 */
check("an address that does not resolve is blocking, not waiting",
  state({ ...READY, siteUrl: null, siteReachable: "unreachable" }, "site-url"), "blocking");
check("…even when NEXT_PUBLIC_SITE_URL was set deliberately",
  state({ ...READY, siteReachable: "unreachable" }, "site-url"), "blocking");
check("…and it says what else breaks, not just search",
  launchChecks({ ...READY, siteReachable: "unreachable" }).find((c) => c.id === "site-url")?.detail
    ?.includes("callback"), true);
check("an address that answers is fine",
  state({ ...READY, siteReachable: "ok" }, "site-url"), "ok");
check("not having probed it is not a failure",
  state({ ...READY, siteReachable: undefined }, "site-url"), "ok");
check("…and the Vercel fallback is still only waiting when it answers",
  state({ ...READY, siteUrl: null, siteReachable: "ok" }, "site-url"), "waiting");
/**
 * „ჯერ enzahome.ge" read as „this is a placeholder" once enzahome.ge WAS the
 * real, live domain. A working address must not be described as temporary.
 */
check("a working undeclared address is not described as temporary",
  launchChecks({ ...READY, siteUrl: null, siteReachable: "ok" })
    .find((c) => c.id === "site-url")?.detail?.startsWith("ჯერ"), false);
check("…but an unprobed one still is",
  launchChecks({ ...READY, siteUrl: null, siteReachable: undefined })
    .find((c) => c.id === "site-url")?.detail?.startsWith("ჯერ"), true);

const summary = launchSummary(launchChecks({ ...PRE, email: false }));
check("the summary counts what is done, what blocks and what waits",
  [summary.blocking, summary.waiting, summary.total], [1, 2, 11]);

console.log(`launch-checks: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
