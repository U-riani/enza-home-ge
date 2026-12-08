/**
 * How often the owner may be told about the same kind of failure.
 *
 * Split from `alert.ts` because that module is `server-only` — it holds the
 * service-role path — and a rule that decides whether a person is woken up
 * deserves a test rather than a comment. Same reason `request-types.ts` and
 * `order-types.ts` exist.
 */

/** One email per kind per this many minutes; the journal keeps every row. */
export const ALERT_THROTTLE_MINUTES = 60;

/**
 * A database that is down fails every checkout, and fifty identical emails
 * teach a person to filter the sender. The eleventh failure is in the journal
 * either way — this only decides whether it also rings.
 *
 * An unreadable timestamp rings: silence is the worse mistake here.
 */
export function shouldNotify(
  lastNotifiedAt: string | null,
  now: Date,
  minutes = ALERT_THROTTLE_MINUTES,
): boolean {
  if (!lastNotifiedAt) return true;
  const since = (now.getTime() - new Date(lastNotifiedAt).getTime()) / 60_000;
  return !Number.isFinite(since) || since >= minutes;
}
