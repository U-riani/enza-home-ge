import Link from "next/link";
import type { SyncHealth, WatchdogHealth } from "@/lib/stock-health";
import { formatDateTime } from "@/lib/format";

/**
 * The one line that says whether the stock on this site is still real (§17).
 *
 * Shown on the dashboard, the stock screen and the journal — the three places
 * someone is already looking. A healthy state is stated quietly rather than
 * hidden: "the figures are from four hours ago" is the sentence that makes the
 * warning meaningful on the day it appears.
 */
export function SyncHealthStrip({
  health,
  watchdog,
}: {
  health: SyncHealth;
  /** whether the nightly CHECK itself is still running (§45) */
  watchdog?: WatchdogHealth;
}) {
  const tone = health.alarming
    ? "border-sale bg-[#fdf1f1] text-[#7a1f1f]"
    : health.state === "never"
      ? "border-line bg-surface text-black/70"
      : "border-[#cfe0f5] bg-[#eff5fd] text-[#13406e]";

  return (
    <div className={`border px-4 py-3 text-[12px] font-light leading-5 ${tone}`}>
      <p>
        {health.alarming && <strong className="font-medium">⚠︎ </strong>}
        {health.message}
      </p>
      {health.lastSuccessAt && (
        <p className="mt-1 text-[11px] opacity-80">
          ბოლო წარმატებული გაშვება: {formatDateTime(health.lastSuccessAt)}
          {health.lastRunStatus && health.lastRunStatus !== "SUCCESS"
            && ` · ბოლო გაშვების სტატუსი: ${health.lastRunStatus}`}
          {" · "}
          <Link href="/admin/integrations" className="underline">ჟურნალი</Link>
        </p>
      )}
      {/* The watchdog cannot raise its own alarm — nothing can, from inside —
          so its silence is stated here, where someone is already looking. */}
      {watchdog && watchdog.state !== "never" && (
        <p className={`mt-1 text-[11px] ${watchdog.alarming ? "font-medium text-sale" : "opacity-80"}`}>
          {watchdog.alarming && "⚠︎ "}
          ავტომატური კონტროლი: {formatDateTime(watchdog.lastCheckAt!)}
          {watchdog.alarming && ` — ${watchdog.message}`}
        </p>
      )}
    </div>
  );
}
