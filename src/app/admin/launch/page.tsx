import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { ADMIN_DB_READY, countAdmin } from "@/lib/admin-db";
import { BLOB_CONFIGURED } from "@/lib/store/media-store";
import { NOTIFICATIONS_CONFIGURED } from "@/lib/notify";
import { ERP_READY } from "@/lib/erp/read";
import { syncHealth } from "@/lib/stock-admin";
import { SITE_URL } from "@/lib/site-url";
import { smsAction, smsReady } from "@/lib/sms-config";
import { probeSms } from "@/lib/sms";
import { bogCredentialShape, probeBog } from "@/lib/payments/bog";
import { probeSiteUrl } from "@/lib/site-probe";
import { probeEmail } from "@/lib/notify-probe";
import { availabilityFrom, bogCredentialsPresent, paymentMisconfigured } from "@/lib/payments/availability";
import { cardPaymentEnabled } from "@/lib/site-config";
import { launchChecks, launchSummary, type Check, type LaunchSnapshot } from "@/lib/launch-checks";

export const dynamic = "force-dynamic";

/**
 * Is the shop ready to open, and what is still missing?
 *
 * This existed only as an audit the owner had to ask for. Everything on it is
 * something the deployment already knows about itself, so the answer is
 * available at any time and from the shop's own admin rather than from me.
 *
 * NO SECRET IS SHOWN — only whether each one is set. The rules that decide
 * what blocks and what merely waits live in `launch-checks.ts`, where they
 * are tested; this page only gathers the facts.
 */
export default async function AdminLaunch() {
  const who = await identity();
  if (!can(who.role, "integrations.view")) return <NoPermission />;

  /**
   * The catalogue count doubles as the database probe: a key that is set and
   * rejected answers nothing, and that is exactly the state worth reporting.
   */
  // honest-read-ok: `null` IS the signal here — the readiness screen reports
  // a key that is present and refused as its own state
  const [priced, visible, stock, sms, cardEnabled, bog, reachable, mail] = await Promise.all([
    ADMIN_DB_READY ? countAdmin("v_active_prices?select=sku").catch(() => null) : null,
    ADMIN_DB_READY
      ? countAdmin("products?select=id&is_visible=eq.true&is_active=eq.true").catch(() => null)
      : null,
    // honest-read-ok: an unreadable sync becomes „no verdict", which the
    // readiness rules show as waiting rather than as green
    ADMIN_DB_READY ? syncHealth().catch(() => null) : null,
    // read-only: asks gosms.ge for the balance, sends nothing, spends nothing
    probeSms(),
    cardPaymentEnabled(),
    // read-only: asks BoG for a token, creates no order and moves no money
    probeBog(),
    // „set" is not „works": a custom domain with no DNS is still the
    // production URL as far as Vercel is concerned
    probeSiteUrl(),
    // read-only: lists Resend's domains, sends no mail
    probeEmail(),
  ]);
  const database = !ADMIN_DB_READY ? "missing" : visible === null ? "unreadable" : "ok";

  const snapshot: LaunchSnapshot = {
    database,
    erp: ERP_READY,
    blob: BLOB_CONFIGURED,
    email: NOTIFICATIONS_CONFIGURED,
    emailGateway:
      mail.state === "ok"
        ? { state: "ok", senderVerified: mail.senderVerified, sender: mail.sender, verified: mail.verified }
        : mail.state === "refused" ? { state: "refused", detail: mail.detail }
        : mail.state === "unreachable" ? { state: "unreachable" }
        : undefined,
    // the client's own verdict, so the screen can never disagree with what sends
    sms: smsReady(),
    smsAction: smsAction(),
    smsGateway:
      sms.state === "ok" ? { state: "ok", balance: sms.balance }
        : sms.state === "refused" ? { state: "refused", reason: sms.reason }
        : sms.state === "unknown" ? { state: "unknown" }
        : undefined,
    cronSecret: Boolean(process.env.CRON_SECRET),
    card: paymentMisconfigured(cardEnabled)
      ? "misconfigured"
      : availabilityFrom(cardEnabled).online === "bog"
        ? "live"
        : bogCredentialsPresent()
          ? "ready-to-test"
          : "absent",
    cardGateway:
      bog.state === "ok" ? { state: "ok" }
        : bog.state === "refused"
          // a secret pasted with a newline fails exactly like a wrong one, so
          // the two are told apart rather than guessed at
          ? { state: "refused", detail: bogDetail(bog.detail) }
          : bog.state === "unreachable" ? { state: "unreachable" }
          : undefined,
    // the probe reports which BoG answered, including when nothing is set
    cardEnvironment: {
      environment: bog.environment,
      recognised: bog.environmentRecognised,
      raw: process.env.BOG_ENVIRONMENT?.trim() ?? "",
    },
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL?.trim() || null,
    servedFrom: SITE_URL.replace(/^https?:\/\//, ""),
    siteReachable: reachable,
    // indexing-rule-ok: the RAW switch on purpose — the screen's job is to say
    // „it is on and it does nothing", which `indexingAllowed()` would hide
    indexing: process.env.ALLOW_INDEXING === "true",
    priced: priced !== null && visible !== null ? { withPrice: priced, visible } : null,
    stock: stock
      ? {
          state:
            stock.state === "fresh" ? "ok"
              : stock.state === "never" ? "never"
              : stock.alarming ? "failed" : "late",
          detail: stock.message,
        }
      : null,
  };

  const checks = launchChecks(snapshot);
  const summary = launchSummary(checks);
  const groups: Check["group"][] = ["მონაცემები", "შეტყობინებები", "გაშვება"];

  const TONE: Record<Check["state"], string> = {
    ok: "border-[#1f6b3a] text-[#1f6b3a]",
    blocking: "border-sale text-sale",
    waiting: "border-[#c98a2e] text-[#7a5a12]",
    optional: "border-line-strong text-black/60",
  };
  const MARK: Record<Check["state"], string> = {
    ok: "✓", blocking: "✗", waiting: "⏳", optional: "·",
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold">გაშვებისთვის მზადყოფნა</h1>
        <p className="mt-1 max-w-[760px] text-[13px] font-light leading-6 text-black/60">
          რა არის უკვე დაყენებული და რა აკლია. გასაღებების მნიშვნელობები აქ არ ჩანს —
          მხოლოდ ის, დაყენებულია თუ არა. ყველა რიცხვი ამ წუთის მდგომარეობაა.
        </p>
        <p className="mt-3 text-[12px] font-light text-black/60">
          მზადაა: <strong className="font-medium text-[#1f6b3a]">{summary.ready}</strong>
          {" · "}აკლია: <strong className="font-medium text-sale">{summary.blocking}</strong>
          {" · "}გაშვების დღისთვის: <strong className="font-medium text-[#7a5a12]">{summary.waiting}</strong>
          {" · "}სულ {summary.total}
        </p>
      </div>

      {groups.map((group) => (
        <section key={group} className="space-y-2">
          <h2 className="text-[13px] font-semibold">{group}</h2>
          <ul className="divide-y divide-line border border-line">
            {checks.filter((c) => c.group === group).map((c) => (
              <li key={c.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center border text-[12px] ${TONE[c.state]}`}
                  aria-hidden
                >
                  {MARK[c.state]}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium">{c.label}</p>
                  <p className="text-[12px] font-light leading-5 text-black/70">{c.detail}</p>
                  {c.action && (
                    <p className="mt-1 text-[11px] font-light leading-4 text-black/55">
                      → {c.action}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** BoG's own refusal, plus the one local cause that looks identical to it. */
function bogDetail(detail: string): string {
  const shape = bogCredentialShape();
  const padded = shape.padded ? " · ⚠︎ გასაღებში ზედმეტი სიმბოლოა (space/newline)" : "";
  return `${detail} (id ${shape.idLength}, secret ${shape.secretLength} სიმბოლო)${padded}`;
}
