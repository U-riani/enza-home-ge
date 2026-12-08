import "server-only";

/**
 * A read that says whether it worked.
 *
 * MEASURED in the panel audit: 33 admin reads ended in `.catch(() => [])`, so
 * a database that refused to answer produced „შეკვეთა ჯერ არ მიგვიღია",
 * „ანგარიში ჯერ არ არის", an empty audit trail and an empty customer list —
 * every one of them a sentence the owner would have believed. The failure was
 * not logged, not shown, and indistinguishable from a quiet day.
 *
 * Two of those lies were fixed one at a time; this is the shape that stops
 * the rest. `value` is still a usable empty list, so a screen renders instead
 * of crashing — but `error` is there, and the screen must say it.
 */
export type Read<T> = { value: T; error: string | null };

export async function read<T>(promise: Promise<T>, fallback: T): Promise<Read<T>> {
  try {
    return { value: await promise, error: null };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    // visible in the server log as well: a screen can be missed, a log is
    // what tells us how long something has been broken
    console.error(`[admin] read failed: ${error}`);
    return { value: fallback, error };
  }
}

/** The first failure among several reads, for one banner instead of five. */
export function firstError(...reads: { error: string | null }[]): string | null {
  return reads.find((r) => r.error)?.error ?? null;
}
