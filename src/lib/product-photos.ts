/**
 * The hand-set photographs of one product, as a list (owner's request,
 * 2026-11-21).
 *
 * 0031 allowed exactly one. The owner photographs a sofa from three angles
 * and wants all three on the product page, with the first one being the shot
 * the cards and the listing use. So the stored shape is an ORDERED LIST, and
 * everything the panel does to it — add, remove, promote, reorder — is a pure
 * function over that list, decided here where it can be tested rather than
 * inside a component where it cannot.
 *
 * 🔴 NOTHING HERE TALKS TO THE DATABASE, AND THAT IS THE POINT. The panel
 * stages the whole list in the browser and publishes it in ONE request, so an
 * owner who adds three photographs and removes one makes a single write and
 * sees a single refresh of the shop — not five half-states, each of which was
 * briefly the live gallery.
 *
 * The same rules are enforced again server-side (`imageListProblem`) and a
 * third time by the trigger in migration 0038, because this file runs in the
 * browser and nothing that runs in a browser is a guard.
 */

/** As many as a product page can reasonably draw; the trigger says the same. */
export const PHOTO_MAX = 12;

/** The column's own ceiling (0031/0038), repeated so the panel can say it. */
export const PHOTO_URL_MAX = 600;

export const PHOTO_MESSAGES = {
  notHttps: "ფოტოს მისამართი https-ით უნდა იწყებოდეს.",
  tooLong: `მისამართი ${PHOTO_URL_MAX} სიმბოლოზე გრძელია.`,
  duplicate: "ეს ფოტო უკვე დამატებულია.",
  full: `მაქსიმუმ ${PHOTO_MAX} ფოტო.`,
  empty: "ფოტოს მისამართი ცარიელია.",
} as const;

/**
 * What is wrong with one address, or nothing.
 *
 * `https://` and then at least one non-space character: `https://` on its own
 * passes a naive `startsWith` and stores a URL that resolves to nothing.
 */
export function photoProblem(raw: unknown): string | null {
  const url = typeof raw === "string" ? raw.trim() : "";
  if (!url) return PHOTO_MESSAGES.empty;
  if (!/^https:\/\/\S+$/.test(url)) return PHOTO_MESSAGES.notHttps;
  if (url.length > PHOTO_URL_MAX) return PHOTO_MESSAGES.tooLong;
  return null;
}

/**
 * Whatever the database handed back, as a list of addresses.
 *
 * The column is `text[] not null default '{}'`, but a row read before
 * migration 0038 has no such field at all and PostgREST answers `undefined` —
 * so the single `admin_image_url` is accepted as a one-element list. That
 * fallback is what lets the storefront keep drawing the owner's photograph
 * during the minutes between a deploy and the migration.
 */
export function photoList(urls: unknown, single?: string | null): string[] {
  const list = Array.isArray(urls)
    ? urls.filter((u): u is string => typeof u === "string" && photoProblem(u) === null)
    : [];
  const unique = [...new Set(list.map((u) => u.trim()))];
  if (unique.length > 0) return unique.slice(0, PHOTO_MAX);
  const one = typeof single === "string" ? single.trim() : "";
  return photoProblem(one) === null ? [one] : [];
}

export type PhotoEdit = { list: string[]; error: string | null };

/** Adds one address to the end of the list, or says why it cannot. */
export function addPhoto(list: string[], raw: string): PhotoEdit {
  const url = raw.trim();
  const problem = photoProblem(url);
  if (problem) return { list, error: problem };
  if (list.includes(url)) return { list, error: PHOTO_MESSAGES.duplicate };
  if (list.length >= PHOTO_MAX) return { list, error: PHOTO_MESSAGES.full };
  return { list: [...list, url], error: null };
}

/** Removes one photograph. An index nobody has leaves the list alone. */
export function removePhoto(list: string[], index: number): string[] {
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return list;
  return list.filter((_, i) => i !== index);
}

/**
 * Moves one photograph one place up or down.
 *
 * Two buttons rather than drag-and-drop: the panel is used on a phone in the
 * showroom as often as on a desk, and a drag target that must be hit with a
 * thumb while the page scrolls is the control that gets the order wrong.
 */
export function movePhoto(list: string[], index: number, delta: number): string[] {
  const to = index + delta;
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return list;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** Puts one photograph first — the shot every card and listing shows. */
export function makeMain(list: string[], index: number): string[] {
  if (!Number.isInteger(index) || index <= 0 || index >= list.length) return list;
  return [list[index], ...list.filter((_, i) => i !== index)];
}

/** Whether the staged list still says what the saved one says. */
export function samePhotos(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((u, i) => u === b[i]);
}

/**
 * What is wrong with a whole list, or nothing — the server's own check.
 *
 * The panel already refuses each of these, which is why this exists: a list
 * arrives at the route as JSON from a browser, and the browser is not the
 * thing that decides what may be stored.
 */
export function imageListProblem(raw: unknown): string | null {
  if (!Array.isArray(raw)) return "არასწორი მოთხოვნა.";
  if (raw.length > PHOTO_MAX) return PHOTO_MESSAGES.full;
  const seen = new Set<string>();
  for (const value of raw) {
    const problem = photoProblem(value);
    if (problem) return problem;
    const url = String(value).trim();
    if (seen.has(url)) return PHOTO_MESSAGES.duplicate;
    seen.add(url);
  }
  return null;
}

/** The list as it will be stored: trimmed, in the order it was given. */
export function cleanIncoming(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.map((v) => String(v).trim()) : [];
}

/**
 * How the panel describes the pending change, before it is published.
 *
 * „გამოქვეყნება" with nothing beside it is a button an owner presses to find
 * out what it does. This sentence is what makes it a decision.
 */
export function describeChange(saved: string[], staged: string[]): string | null {
  if (samePhotos(saved, staged)) return null;
  const added = staged.filter((u) => !saved.includes(u)).length;
  const removed = saved.filter((u) => !staged.includes(u)).length;
  const parts: string[] = [];
  if (added > 0) parts.push(`${added} დაემატა`);
  if (removed > 0) parts.push(`${removed} წაიშალა`);
  if (parts.length === 0) parts.push("რიგი შეიცვალა");
  return `გამოსაქვეყნებელია: ${parts.join(", ")}.`;
}
