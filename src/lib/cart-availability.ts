/**
 * What the basket is told about stock (§20).
 *
 * Data-free and client-safe: the checkout modal renders these sentences and
 * the API route maps the database's refusal onto the same wording, so a
 * customer who hits the check before submitting and one who loses the race
 * (§21) read the same thing.
 */

export type AvailabilityRow = {
  sku: string;
  requested: number;
  /** null when the website has no stock figure for this product */
  available: number | null;
  has_stock_data: boolean;
  ok: boolean;
};

/**
 * The line to tell the customer about.
 *
 * One at a time, and the largest shortfall first: a basket with three
 * problems is a conversation, not a list of errors.
 */
export function firstShortage(rows: AvailabilityRow[]): AvailabilityRow | null {
  const short = rows
    .filter((r) => !r.ok && r.has_stock_data)
    .sort((a, b) => (b.requested - (b.available ?? 0)) - (a.requested - (a.available ?? 0)));
  return short[0] ?? null;
}

/**
 * The shortages in a basket, worked out from live stock on the spot.
 *
 * WHY IT IS COMPUTED HERE AS WELL. The authoritative check runs in the
 * database, but only when the checkout form is submitted — so a customer
 * whose basket cannot be filled used to type a name, a phone number, a city
 * and an address before anything told them. The basket already knows: the
 * live figure is on the page beside every card.
 *
 * It must answer EXACTLY as `check_cart_availability` does, or the basket and
 * the last step contradict each other:
 *
 *   · a SKU the live source has no row for is NEVER short — 1,983 products
 *     have no row and the database accepts an order for every one of them;
 *   · two lines of one SKU draw on one shelf, so the test is on the summed
 *     quantity, not per line.
 *
 * It is a warning, never a block. §21 says stock moves and the server decides;
 * a figure a few seconds old must not be allowed to refuse a valid order.
 */
export function shortagesFor(
  lines: { sku: string; quantity: number }[],
  stock: Record<string, { available: number | null; has_data: boolean }>,
): Record<string, AvailabilityRow> {
  const asked = new Map<string, number>();
  for (const line of lines) {
    const sku = String(line.sku);
    const want = Math.max(0, Math.trunc(line.quantity) || 0);
    if (!sku || want === 0) continue;
    asked.set(sku, (asked.get(sku) ?? 0) + want);
  }

  const out: Record<string, AvailabilityRow> = {};
  for (const [sku, requested] of asked) {
    const row = stock[sku];
    if (!row?.has_data) continue;
    const available = row.available ?? 0;
    if (requested <= available) continue;
    out[sku] = { sku, requested, available, has_stock_data: true, ok: false };
  }
  return out;
}

/**
 * Wording.
 *
 * "0 available" is said as "ამჟამად არ არის" rather than "0 ცალია" — a
 * customer reading a zero wonders whether the site is broken.
 */
export function shortageText(row: AvailabilityRow, name?: string): string {
  const what = name?.trim() || `SKU ${row.sku}`;
  const have = row.available ?? 0;
  if (have <= 0) {
    return `„${what}" ამჟამად მარაგში არ არის. ამოიღეთ კალათიდან ან დაგვიკავშირდით — ` +
      `შეკვეთით მოტანის შესაძლებლობას შევამოწმებთ.`;
  }
  return `„${what}" — მარაგშია ${have} ცალი, კალათაში ${row.requested}. ` +
    `შეამცირეთ რაოდენობა ${have}-მდე ან დაგვიკავშირდით.`;
}

/**
 * Parses the database's own refusal, which arrives as
 * `INSUFFICIENT_STOCK: <sku> want <n> available <m>`.
 *
 * It is parsed rather than re-queried because by the time it is raised the
 * figure has already changed once; re-reading would risk showing a third
 * number, and §21 says the only honest thing is what the refusal saw.
 */
export function parseShortage(message: string): AvailabilityRow | null {
  const m = /INSUFFICIENT_STOCK:\s*(\S+)\s+want\s+(\d+)\s+available\s+(\d+)/.exec(message);
  if (!m) return null;
  return {
    sku: m[1],
    requested: Number(m[2]),
    available: Number(m[3]),
    has_stock_data: true,
    ok: false,
  };
}
