import "server-only";
import { insertAdmin, selectAdmin } from "@/lib/admin-db";
import { notifySyncFailure } from "@/lib/notify";
import { shouldNotify } from "@/lib/alert-rule";

/**
 * Tells the owner when something customer-facing broke (§45).
 *
 * A failed checkout used to end as „სცადეთ თავიდან" on the customer's screen
 * and a `console.error` in Vercel's live log stream — which cannot be read
 * after the fact, as the watchdog work on 2026-10-23 established. So a
 * checkout that fails at three in the morning is a sale lost in silence, and
 * the owner finds out when somebody telephones.
 *
 * Two things happen, and they are deliberately separate:
 *
 *   · EVERY failure is written to the integration journal, because the
 *     evidence is what makes the next morning's question answerable;
 *   · an email goes out at most once an hour per kind, because a database
 *     that is down fails every checkout and fifty identical emails teach a
 *     person to filter the sender — the eleventh failure is in the journal
 *     either way.
 */

/**
 * Records a failure and, if it is the first in a while, sends one email.
 *
 * Never throws and never blocks the answer the customer is waiting for: the
 * caller runs this after the response has gone out.
 */
export async function alertFailure(
  kind: string,
  message: string,
  context: Record<string, unknown> = {},
): Promise<void> {
  const now = new Date();
  try {
    // the last time this KIND was emailed about, read before the new row is
    // written so the new one cannot throttle itself
    const previous = await selectAdmin<{ started_at: string; status: string }[]>(
      `integration_logs?integration_type=eq.${kind}&status=eq.FAILED` +
        "&select=started_at,status&order=started_at.desc&limit=1",
    // honest-read-ok: an unreadable alert history means „nothing sent yet",
    // so the alarm goes out again — a duplicate warning beats a missed one
    ).catch(() => []);

    await insertAdmin("integration_logs", {
      integration_type: kind,
      status: "FAILED",
      records_received: 0,
      records_inserted: 0,
      records_updated: 0,
      records_failed: 1,
      started_at: now.toISOString(),
      finished_at: now.toISOString(),
      error_message: message.slice(0, 400),
    });

    if (shouldNotify(previous[0]?.started_at ?? null, now)) {
      await notifySyncFailure(message.slice(0, 300), { kind, ...context });
    }
  } catch {
    // an alarm that fails must not become a second failure; the customer's
    // own answer has already been sent
  }
}
