import { assessSync, assessWatchdog } from "@/lib/stock-health";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const NOW = new Date("2026-10-21T09:00:00.000Z");
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

/**
 * The job runs daily at 05:00. These thresholds are the whole decision: too
 * tight and the panel cries wolf every morning, too loose and a shop sells
 * three days of stale stock without a word.
 */

// ---- nothing has run yet ---------------------------------------------
const never = assessSync({ now: NOW, lastSuccessAt: null, lastRunAt: null, lastRunStatus: null });
check("a project with no runs is not an alarm", never.state, "never");
check("…and says so plainly", never.alarming, false);

// ---- the normal morning ----------------------------------------------
const fresh = assessSync({
  now: NOW, lastSuccessAt: ago(4), lastRunAt: ago(4), lastRunStatus: "SUCCESS",
});
check("four hours old is fresh", fresh.state, "fresh");
check("…and quiet", fresh.alarming, false);
check("…and states the age, so the warning means something later",
  fresh.message.includes("4"), true);
check("the age is reported in hours", fresh.hoursSinceSuccess, 4);

// ---- one missed night ------------------------------------------------
check("25 hours is still within the daily window",
  assessSync({ now: NOW, lastSuccessAt: ago(25), lastRunAt: ago(25), lastRunStatus: "SUCCESS" }).state,
  "fresh");
const late = assessSync({
  now: NOW, lastSuccessAt: ago(30), lastRunAt: ago(30), lastRunStatus: "SUCCESS",
});
check("30 hours means a night was missed", late.state, "late");
check("…and that is worth someone's attention", late.alarming, true);

// ---- two missed nights -----------------------------------------------
const stale = assessSync({
  now: NOW, lastSuccessAt: ago(55), lastRunAt: ago(55), lastRunStatus: "SUCCESS",
});
check("55 hours is stale, not merely late", stale.state, "stale");
check("…and says the site is showing old figures",
  stale.message.includes("ძველ"), true);
check("…in days, because hours stop meaning anything",
  stale.message.includes("2 დღე"), true);

// ---- a failed run is the live problem, whatever came before ----------
const failing = assessSync({
  now: NOW, lastSuccessAt: ago(5), lastRunAt: ago(1), lastRunStatus: "FAILED",
});
check("a failure newer than the success wins", failing.state, "failing");
check("…even when the last success was hours ago", failing.alarming, true);
check("…and the age of that success is still reported",
  failing.hoursSinceSuccess, 5);
check("a failure with no success ever is also failing",
  assessSync({ now: NOW, lastSuccessAt: null, lastRunAt: ago(1), lastRunStatus: "FAILED" }).state,
  "failing");
// a success AFTER a failure means the problem fixed itself
check("a success newer than the failure is fresh again",
  assessSync({ now: NOW, lastSuccessAt: ago(1), lastRunAt: ago(1), lastRunStatus: "SUCCESS" }).state,
  "fresh");

// ---- a partial run: applied, but not entirely ------------------------
const partial = assessSync({
  now: NOW, lastSuccessAt: ago(3), lastRunAt: ago(3),
  lastRunStatus: "PARTIAL", lastRunFailed: 37,
});
check("a partial run is fresh in age", partial.state, "fresh");
check("…but still alarming, because 37 rows were not applied", partial.alarming, true);
check("…and the count is in the message", partial.message.includes("37"), true);
check("a SUCCESS that nonetheless failed rows is alarming too",
  assessSync({
    now: NOW, lastSuccessAt: ago(2), lastRunAt: ago(2),
    lastRunStatus: "SUCCESS", lastRunFailed: 5,
  }).alarming, true);

// ---- nonsense input must not produce nonsense output -----------------
check("an unparseable timestamp is treated as no success",
  assessSync({ now: NOW, lastSuccessAt: "not a date", lastRunAt: ago(1), lastRunStatus: "SUCCESS" }).state,
  "failing");
check("a success in the future does not report negative hours",
  assessSync({ now: NOW, lastSuccessAt: ago(-3), lastRunAt: ago(-3), lastRunStatus: "SUCCESS" }).hoursSinceSuccess,
  0);
check("every state carries a message",
  ["never", "fresh", "late", "stale", "failing"].filter((state) => {
    const all = [never, fresh, late, stale, failing];
    return !all.find((h) => h.state === state)?.message;
  }), []);

// ---- and is the watchdog itself still alive? (§17, §45) ---------------
/**
 * `assessSync` answers "did the sync run?" — but only when something asks,
 * and the thing that asks every night is another cron. That cron used to
 * write nothing at all, so a watchdog that had silently stopped looked
 * exactly like one that was working. It now leaves one row, and this reads it.
 */
check("a watchdog that ran last night is fresh",
  assessWatchdog(NOW, ago(24)).state, "fresh");
check("…and raises nothing", assessWatchdog(NOW, ago(24)).alarming, false);
check("…nor does one that ran an hour ago",
  assessWatchdog(NOW, ago(1)).state, "fresh");
check("26 hours is still within one missed start",
  assessWatchdog(NOW, ago(26)).state, "fresh");
check("past that it is late", assessWatchdog(NOW, ago(27)).state, "late");
check("…and that IS an alarm — nothing else can see it",
  assessWatchdog(NOW, ago(27)).alarming, true);
check("…with the hours in the message",
  assessWatchdog(NOW, ago(50)).message.includes("50"), true);

// never having run is not a fault: nothing has been switched on yet
check("never run is not an alarm", assessWatchdog(NOW, null).alarming, false);
check("…and says so plainly", assessWatchdog(NOW, null).state, "never");
check("…with no invented hours", assessWatchdog(NOW, null).hoursSince, null);

check("the hours are rounded to one decimal, not a long float",
  assessWatchdog(NOW, ago(27.456)).hoursSince, 27.5);
check("the timestamp is carried through for the screen",
  assessWatchdog(NOW, ago(5)).lastCheckAt, ago(5));

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
