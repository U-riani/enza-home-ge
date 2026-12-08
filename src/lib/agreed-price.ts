/**
 * The price a consultant agreed with a customer, on one line of one order
 * (owner's request, 2026-11-21).
 *
 * 🔴 WHAT THIS IS NOT. §25's editor prices an added line from the published
 * list inside the database, and 0016 says why in as many words: „a replacement
 * item offered at a price typed into a form is exactly the unconfirmed figure
 * this project has spent its life keeping away from customers". That rule is
 * untouched. A figure typed here never becomes a catalogue price, never
 * reaches the storefront, and never replaces `unit_price_at_purchase` — it is
 * a concession to one named customer, recorded beside the original with a
 * reason and a name on it.
 *
 * This module holds the arithmetic and the refusals, away from both the form
 * and the route, so they can be tested without a database and so the browser
 * and the server cannot disagree about what a valid price is. The database
 * refuses the same things again — a check in a form is a courtesy, not a
 * guard.
 */

/** The database's own refusals, in words the sales team can act on. */
export const PRICE_MESSAGES: Record<string, string> = {
  PRICE_INVALID:
    "ფასი უნდა იყოს 0-ზე მეტი რიცხვი. უარყოფითი, ნული ან ცარიელი ველი არ მიიღება.",
  PRICE_LOCKED_BY_RETURN:
    "ამ პოზიციაზე დაბრუნება უკვე გაფორმებულია — ფასი აღარ იცვლება, რადგან ანაზღაურება ძველ ფასზეა დათვლილი.",
  ITEM_NOT_ACTIVE: "პოზიცია აქტიური არ არის — ამოღებულ ან დაბრუნებულ ხაზს ფასი არ ეცვლება.",
  NO_AGREED_PRICE: "ამ პოზიციას ხელით მითითებული ფასი არ აქვს.",
};

/** The reasons a consultant reaches for, so the common case is one click. */
export const QUICK_REASONS = [
  "შეთანხმებული ფასდაკლება",
  "ექსპოზიციის ნიმუში",
  "მცირე დეფექტი",
  "კომპლექტში შეძენა",
  "ლოიალური კლიენტი",
] as const;

/**
 * A drop steeper than this gets a warning in the form.
 *
 * Not a refusal: the owner may genuinely clear an exposition piece at a third
 * of its price, and a system that forbids it would be worked around with a
 * price typed into the note field, where nothing could count it. Forty per
 * cent is the point at which a plausible negotiation and a misplaced decimal
 * point stop looking alike.
 */
export const SHARP_DROP_PERCENT = 40;

export type PriceChange = {
  /** what the customer pays per unit after the change */
  effective: number;
  /** the whole line at the new price */
  lineTotal: number;
  /** ₾ given away on this line — negative when the price went UP */
  delta: number;
  /** the same as a percentage of the original, or null when the original is 0 */
  percent: number | null;
  direction: "down" | "up" | "same";
};

/** Two decimal places, the way `numeric(12,2)` stores it. */
const money = (n: number) => Math.round(n * 100) / 100;

/**
 * A typed price, or null when it is not one.
 *
 * Accepts what a person actually types: a comma for the decimal point, spaces,
 * and a ₾ sign pasted along with the figure. Refuses an empty field, text, 0
 * and anything negative — the four things requirement 4 names — and anything
 * that is not finite, which is where `Number("")` → 0 and `Number("1e999")` →
 * Infinity would otherwise slip through.
 */
export function parseAgreedPrice(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? money(raw) : null;
  }
  const text = String(raw ?? "").trim().replace(/\s/g, "").replace(/₾/g, "").replace(",", ".");
  if (text === "" || !/^\d*\.?\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return null;
  // beyond `numeric(12,2)` the database would refuse it anyway; saying so here
  // is clearer than a 503
  if (value > 9_999_999_999) return null;
  return money(value);
}

/** What changes, in the figures the screen and the log both want. */
export function priceChange(original: number, agreed: number, quantity: number): PriceChange {
  const effective = money(agreed);
  const delta = money((original - effective) * quantity);
  return {
    effective,
    lineTotal: money(effective * quantity),
    delta,
    percent: original > 0 ? money((original - effective) / original * 100) : null,
    direction: effective < original ? "down" : effective > original ? "up" : "same",
  };
}

export type PriceWarning = { level: "warn"; text: string };

/**
 * The hint shown before the save, never instead of it.
 *
 * Two cases are worth a human's attention and neither is an error: a price
 * ABOVE the published one, which is legitimate for a bespoke line and is also
 * what a mistyped discount looks like; and a drop steep enough to be a
 * decimal point in the wrong place.
 */
export function priceWarning(original: number, agreed: number): PriceWarning | null {
  const { direction, percent } = priceChange(original, agreed, 1);
  if (direction === "up") {
    return {
      level: "warn",
      text: "ახალი ფასი საწყისზე მაღალია — დარწმუნდით, რომ ეს შეთანხმებულია.",
    };
  }
  if (percent !== null && percent >= SHARP_DROP_PERCENT) {
    return {
      level: "warn",
      text: `ფასდაკლება ${percent}%-ია — შეამოწმეთ, მძიმე სწორ ადგილასაა.`,
    };
  }
  return null;
}

/**
 * The reason, as the database will see it.
 *
 * A quick choice and a free comment become one sentence, because the audit
 * trail has one `reason` column and a reason split across two fields is a
 * reason nobody can read back. The 3-character floor is the database's, repeated
 * here so the button can be disabled rather than the request refused.
 */
export const REASON_MIN = 3;

export function composeReason(quick: string, comment: string): string {
  const parts = [quick.trim(), comment.trim()].filter(Boolean);
  return parts.join(" — ");
}

export function reasonAcceptable(reason: string): boolean {
  return reason.trim().length >= REASON_MIN;
}
