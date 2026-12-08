/**
 * Wording and arithmetic for the money screens (§31.9–§31.11, §31.3, §31.14).
 *
 * Data-free, so both the server pages and any client component can use it.
 * The arithmetic lives here for one reason: a list screen shows a window of
 * rows, and a sum over that window must never be presented as the sum over
 * everything. `windowNote()` and `sumShown()` are a pair — the number and the
 * sentence that qualifies it.
 */

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  PENDING: "მოლოდინში",
  PAID: "გადახდილი",
  FAILED: "ჩავარდა",
  VOID: "გაუქმებული",
};

export const RETURN_STATUS_LABEL: Record<string, string> = {
  ACCEPTED: "მიღებული",
  REJECTED: "უარყოფილი",
  COMPLETED: "დასრულებული",
};

export const REFUND_STATUS_LABEL: Record<string, string> = {
  PENDING: "მოლოდინში",
  COMPLETED: "დაბრუნებული",
  FAILED: "ჩავარდა",
};

export const METHOD_LABEL: Record<string, string> = {
  CASH: "ნაღდი",
  TBC: "TBC",
  BOG: "BOG",
};

export const ITEM_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "აქტიური",
  REMOVED: "ამოღებული",
  RETURNED: "დაბრუნებული",
};

export const label = (map: Record<string, string>, key: string | null | undefined) =>
  (key && map[key]) || key || "—";

export const money = (v: string | number | null | undefined) =>
  `${Number(v ?? 0).toLocaleString("ka-GE", { minimumFractionDigits: 2 })} ₾`;

/** Sums one numeric field of the rows actually on screen. */
export function sumShown<T>(rows: T[], pick: (row: T) => string | number | null): number {
  return rows.reduce((n, row) => n + Number(pick(row) ?? 0), 0);
}

/**
 * The sentence that keeps a windowed figure honest.
 *
 * Returns null when nothing is hidden — a qualifier on a complete list is
 * noise, and noise is what makes people stop reading qualifiers.
 */
export function windowNote(shown: number, total: number | null): string | null {
  if (total === null) return shown > 0 ? `ნაჩვენებია ${shown}` : null;
  if (total <= shown) return null;
  return `ნაჩვენებია უახლესი ${shown} / ${total.toLocaleString("ka-GE")}-დან — ` +
    `ქვემოთ მოცემული ჯამი მხოლოდ ნაჩვენებს ეხება`;
}
