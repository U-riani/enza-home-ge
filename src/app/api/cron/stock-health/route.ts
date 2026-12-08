import { NextResponse } from "next/server";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { notifySyncFailure } from "@/lib/notify";
import { lastHealthCheckAt, recordHealthCheck, syncHealth } from "@/lib/stock-admin";
import { assessWatchdog } from "@/lib/stock-health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * A dead man's switch for the nightly sync (§17, §45).
 *
 * The sync cron reports its own failures — but only if it runs. A cron that
 * was never registered, was disabled, or whose deployment stopped carrying it
 * fails silently in the one way that matters: no run, no journal row, no
 * email, and a storefront quietly serving last week's stock.
 *
 * So this runs separately, three hours later, and asks the only question that
 * matters: when did stock last update? If the answer is older than a night it
 * says so, by email, once per run. The admin strip says the same thing on
 * screen — this is for the days nobody opens the panel.
 *
 * It leaves exactly ONE row behind, rewritten each run.
 *
 * It used to write nothing at all — a journal entry saying "I checked and it
 * was fine" is noise — and the cost of that was the thing this route exists
 * to prevent, one level up: a watchdog that was never registered, lost its
 * secret or stopped being carried by the deployment is indistinguishable from
 * one that is working, because both leave no trace. On 2026-10-23 there was
 * no way to tell. A single row, always current, answers it without the
 * journal growing by a row a day.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET არ არის კონფიგურირებული." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "არ არის ავტორიზებული." }, { status: 401 });
  }
  if (!ADMIN_DB_READY) {
    return NextResponse.json({ skipped: "SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 });
  }

  const [health, previousCheck] = await Promise.all([syncHealth(), lastHealthCheckAt()]);
  // read BEFORE this run overwrites it: how long the watchdog itself was quiet
  const watchdog = assessWatchdog(new Date(), previousCheck);

  // "never run" is not an alarm: nothing has been configured to run yet, and
  // a daily email about a feature nobody has switched on teaches people to
  // filter the sender
  if (health.alarming) {
    await notifySyncFailure(health.message, {
      state: health.state,
      hoursSinceSuccess: health.hoursSinceSuccess ?? "—",
      lastSuccessAt: health.lastSuccessAt ?? "—",
      lastRunStatus: health.lastRunStatus ?? "—",
    });
  }

  await recordHealthCheck(health.state);

  return NextResponse.json({
    ok: true,
    state: health.state,
    alarming: health.alarming,
    hoursSinceSuccess: health.hoursSinceSuccess,
    notified: health.alarming,
    message: health.message,
    // what the previous run looked like from here — a gap means this cron
    // itself had stopped, which nothing else can see
    watchdog: {
      previousRunAt: watchdog.lastCheckAt,
      hoursSincePreviousRun: watchdog.hoursSince,
      state: watchdog.state,
    },
  });
}
