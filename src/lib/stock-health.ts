/**
 * Is the daily stock synchronisation still happening? (§17, §32, §45)
 *
 * The cron runs at 05:00 and writes a journal entry either way. That is the
 * record — but nobody reads a journal unprompted, and a sync that quietly
 * stops is the worst kind of failure this site can have: every page keeps
 * showing yesterday's figures with complete confidence, the checkout keeps
 * refusing or allowing orders against them, and nothing anywhere looks wrong.
 *
 * So the state is computed here, in one place, and said out loud on the
 * screens where someone is already looking.
 *
 * Pure and data-free: the thresholds are the decision, and a decision wants a
 * test rather than a comment.
 */

export type SyncState = "never" | "fresh" | "late" | "stale" | "failing";

export type SyncHealth = {
  state: SyncState;
  /** true when someone needs to do something about it */
  alarming: boolean;
  hoursSinceSuccess: number | null;
  lastSuccessAt: string | null;
  lastRunStatus: string | null;
  message: string;
};

export type SyncHealthInput = {
  now: Date;
  /** the most recent run that succeeded, wholly or partially */
  lastSuccessAt: string | null;
  /** the most recent run of any outcome */
  lastRunAt: string | null;
  lastRunStatus: string | null;
  /** rows the most recent run could not apply */
  lastRunFailed?: number;
};

/**
 * The job runs daily, so one missed night is 24 hours plus slack. 26 allows
 * for a late start; past 50 a second night has gone by, which is no longer a
 * hiccup.
 */
const LATE_AFTER_HOURS = 26;
const STALE_AFTER_HOURS = 50;

const hours = (from: Date, to: Date) => (to.getTime() - from.getTime()) / 3_600_000;

/**
 * And is the watchdog itself still alive? (§17, §45)
 *
 * `assessSync` answers "did the sync run?" — but only when something asks it,
 * and the thing that asks it every night is another cron. A cron that was
 * never registered, lost its secret, or stopped being carried by the current
 * deployment fails in exactly the way it exists to catch: **no run, no email,
 * no trace**. On 2026-10-23 there was no way to tell a healthy watchdog from a
 * dead one, because it deliberately wrote nothing at all.
 *
 * So it records each run, and this says whether that record is recent. It
 * cannot raise its own alarm — nothing can, from inside — but it turns
 * "unknowable" into "visible on the screen an operator already opens".
 */
export type WatchdogState = "never" | "fresh" | "late";

export type WatchdogHealth = {
  state: WatchdogState;
  /** true when the watchdog has run before and has now stopped */
  alarming: boolean;
  hoursSince: number | null;
  lastCheckAt: string | null;
  message: string;
};

export function assessWatchdog(now: Date, lastCheckAt: string | null): WatchdogHealth {
  if (!lastCheckAt) {
    // never having run is not an alarm: nothing has been switched on yet, and
    // a daily complaint about an unconfigured feature teaches people to
    // ignore the sender
    return {
      state: "never",
      alarming: false,
      hoursSince: null,
      lastCheckAt: null,
      message: "მარაგის კონტროლი ჯერ არ გაშვებულა.",
    };
  }
  const since = Math.round(hours(new Date(lastCheckAt), now) * 10) / 10;
  if (since <= LATE_AFTER_HOURS) {
    return {
      state: "fresh",
      alarming: false,
      hoursSince: since,
      lastCheckAt,
      message: "მარაგის კონტროლი მუშაობს.",
    };
  }
  return {
    state: "late",
    alarming: true,
    hoursSince: since,
    lastCheckAt,
    message:
      `მარაგის ავტომატური კონტროლი ${Math.round(since)} საათია არ გაშვებულა — ` +
      "ანუ სინქრონიზაციის გაჩერებას შესაძლოა ვერავინ შეამჩნიოს.",
  };
}

export function assessSync(input: SyncHealthInput): SyncHealth {
  const { now, lastSuccessAt, lastRunAt, lastRunStatus } = input;
  const failed = input.lastRunFailed ?? 0;

  const successDate = lastSuccessAt ? new Date(lastSuccessAt) : null;
  const valid = successDate && !Number.isNaN(successDate.getTime()) ? successDate : null;
  const since = valid ? hours(valid, now) : null;

  if (!lastRunAt && !valid) {
    return {
      state: "never",
      alarming: false,
      hoursSinceSuccess: null,
      lastSuccessAt: null,
      lastRunStatus: null,
      message: "APEX-ის სინქრონიზაცია ჯერ არ გაშვებულა.",
    };
  }

  const runDate = lastRunAt ? new Date(lastRunAt) : null;
  const lastRunIsNewer = runDate && valid ? runDate > valid : Boolean(runDate);

  // a failed run that is newer than the last success is the live problem,
  // whatever the clock says about the success before it
  if (lastRunIsNewer && lastRunStatus === "FAILED") {
    return {
      state: "failing",
      alarming: true,
      hoursSinceSuccess: since === null ? null : round(since),
      lastSuccessAt,
      lastRunStatus,
      message: valid
        ? `ბოლო სინქრონიზაცია ჩავარდა. წარმატებული გაშვებიდან გასულია ${round(since!)} საათი — `
          + "მარაგი ამ დროის შემდეგ არ განახლებულა."
        : "სინქრონიზაცია ჩავარდა და წარმატებული გაშვება ჯერ არ ყოფილა.",
    };
  }

  if (since === null) {
    return {
      state: "failing",
      alarming: true,
      hoursSinceSuccess: null,
      lastSuccessAt: null,
      lastRunStatus,
      message: "სინქრონიზაცია გაშვებულა, მაგრამ წარმატებული გაშვება არ ფიქსირდება.",
    };
  }

  if (since > STALE_AFTER_HOURS) {
    return {
      state: "stale",
      alarming: true,
      hoursSinceSuccess: round(since),
      lastSuccessAt,
      lastRunStatus,
      message: `მარაგი ${Math.floor(since / 24)} დღეზე მეტია არ განახლებულა `
        + `(${round(since)} საათი). საიტი ძველ რიცხვებს აჩვენებს.`,
    };
  }

  if (since > LATE_AFTER_HOURS) {
    return {
      state: "late",
      alarming: true,
      hoursSinceSuccess: round(since),
      lastSuccessAt,
      lastRunStatus,
      message: `ღამის სინქრონიზაცია არ ჩანს — ბოლო წარმატებიდან ${round(since)} საათია.`,
    };
  }

  const partial = lastRunStatus === "PARTIAL" || failed > 0;
  return {
    state: "fresh",
    alarming: partial,
    hoursSinceSuccess: round(since),
    lastSuccessAt,
    lastRunStatus,
    message: partial
      ? `მარაგი განახლებულია (${round(since)} სთ წინ), მაგრამ ბოლო გაშვებაში `
        + `${failed} ხაზი ვერ ჩაიწერა — იხილეთ ინტეგრაციის ჟურნალი.`
      : `მარაგი განახლებულია — ${round(since)} საათის წინ.`,
  };
}

const round = (n: number) => Math.max(0, Math.round(n * 10) / 10);
