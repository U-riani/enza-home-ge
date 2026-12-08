/**
 * Grouping batched rows back onto the record they belong to.
 *
 * A screen of orders reads payments, refunds, returns and the audit trail in
 * one query each instead of one per order (§ admin, owner's item 2). That
 * saving is only safe if every row lands on the right order: a bug here does
 * not throw, it shows one customer's payment under another customer's name.
 *
 * Pure and tested for exactly that reason; the readers are server-only and
 * cannot be exercised from a test.
 */
export function groupRows<T>(rows: T[], keyOf: (row: T) => string): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const row of rows) {
    const key = keyOf(row);
    // a row with no key belongs to nothing and must not be attached to the
    // first order on the screen, which is what a `?? ""` bucket would do
    if (!key) continue;
    (out[key] ??= []).push(row);
  }
  return out;
}

/** The ids of a batch, quoted for PostgREST's `in.(…)`. */
export function idList(ids: string[]): string {
  return ids
    .filter((id) => /^[0-9a-zA-Z-]{1,64}$/.test(id))
    .map((id) => `"${id}"`)
    .join(",");
}
