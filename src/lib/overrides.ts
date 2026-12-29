/**
 * What a person changed by hand, laid over what the imports wrote.
 *
 * The owner corrects a product — a colour, a size, a description — and
 * expects the correction to still be there tomorrow. The nightly ERP sync
 * never touches content, but the Excel Product Master import replaces every
 * field whose spreadsheet cell is not empty, so a correction written into a
 * base column would last until the next upload.
 *
 * So corrections live in `products.admin_overrides`, which no importer reads
 * or writes, and this module is the ONE place that merges the two. Every
 * surface — product page, listing, search, cards, admin — is built by
 * `assemble()` in `catalogue.ts`, so they all inherit the same answer and
 * cannot drift apart.
 *
 * Pure and data-free: the precedence rule is the decision, and a decision
 * wants a test rather than a comment.
 */

/**
 * The fields a person may correct.
 *
 * Exactly the text fields `apply_product_master` overwrites, plus `size`,
 * which the ERP carries and the catalogue has never read. Anything not on
 * this list is refused rather than stored — an override nothing reads is
 * indistinguishable from one that did not save.
 */
export const OVERRIDABLE_FIELDS = [
  "name_ka",
  "subtitle_ka",
  "description_ka",
  "brand",
  "material",
  "colour_ka",
  "size",
  "badge_ka",
  "seo_title",
  "seo_description",
] as const;

export type OverridableField = (typeof OVERRIDABLE_FIELDS)[number];

/**
 * One correction, and what it replaced.
 *
 * `base` is the value the field held when the person decided to change it.
 * It is what makes drift visible later: without it, "the ERP has changed
 * this since" is unanswerable, and the owner asked explicitly not to have a
 * black box.
 */
export type Override = {
  value: string;
  base: string | null;
  at: string;
  by: string | null;
};

export type OverrideMap = Partial<Record<OverridableField, Override>>;

/** A product row as the importers left it, before any correction. */
export type BaseFields = Partial<Record<OverridableField, string | null>>;

const FIELD_SET = new Set<string>(OVERRIDABLE_FIELDS);

/** Longer than any of these fields needs to be, short enough to render. */
export const OVERRIDE_MAX = 600;

/**
 * Keeps only what can actually be applied.
 *
 * A key nothing renders, a blank value, or a value longer than a page can
 * show is dropped. Stored rubbish would be invisible in the admin screen and
 * would quietly grow the row for ever.
 */
export function cleanOverrideMap(raw: unknown): OverrideMap {
  const out: OverrideMap = {};
  if (!raw || typeof raw !== "object") return out;

  for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!FIELD_SET.has(key)) continue;
    if (!entry || typeof entry !== "object") continue;

    const e = entry as Record<string, unknown>;
    const value = typeof e.value === "string" ? e.value.trim() : "";
    if (!value || value.length > OVERRIDE_MAX) continue;

    out[key as OverridableField] = {
      value,
      base: typeof e.base === "string" ? e.base : null,
      at: typeof e.at === "string" ? e.at : new Date(0).toISOString(),
      by: typeof e.by === "string" ? e.by : null,
    };
  }
  return out;
}

/**
 * The value each field should render: the correction when there is one,
 * otherwise exactly what the importers wrote.
 *
 * Fields with no override are returned untouched — including nulls, because
 * "no description" is a fact and an empty string is not the same thing.
 */
export function applyOverrides<T extends BaseFields>(base: T, raw: unknown): T {
  const overrides = cleanOverrideMap(raw);
  if (Object.keys(overrides).length === 0) return base;

  const merged = { ...base } as T;
  for (const [field, override] of Object.entries(overrides)) {
    (merged as Record<string, unknown>)[field] = override.value;
  }
  return merged;
}

/**
 * Fields whose underlying value has moved since the correction was made.
 *
 * The owner asked to be told rather than left with a black box: the
 * correction keeps winning, and the admin screen says "the ERP changed this,
 * your version still applies" so they can decide.
 *
 * A null base and a null current value agree — an import that left a field
 * empty has not changed anything.
 */
export type Drift = {
  field: OverridableField;
  /** what it was when the person overrode it */
  was: string | null;
  /** what the importers have put there since */
  now: string | null;
  /** what the site is actually showing */
  showing: string;
};

export function overrideDrift(raw: unknown, base: BaseFields): Drift[] {
  const overrides = cleanOverrideMap(raw);
  const out: Drift[] = [];

  for (const [field, override] of Object.entries(overrides) as [
    OverridableField,
    Override,
  ][]) {
    const current = base[field] ?? null;
    const was = override.base ?? null;
    if (current === was) continue;
    out.push({ field, was, now: current, showing: override.value });
  }
  return out;
}

/** Builds the stored shape for one correction. */
export function makeOverride(
  value: string,
  base: string | null,
  by: string | null,
  now = new Date(),
): Override {
  return { value: value.trim(), base, at: now.toISOString(), by };
}

/**
 * The gallery as published, with the hand-set photographs in front of it.
 *
 * Kept here with the other precedence rules rather than inside `assemble()`,
 * for the same reason `applyOverrides` is: a rule about which value wins is a
 * decision, and a decision wants a test.
 *
 * A URL that is already in the published gallery is MOVED to the front rather
 * than repeated — pasting the address of an existing photo to promote it is a
 * reasonable thing to do, and it must not produce the same picture twice in
 * the carousel. Anything that is not an https URL is ignored, so a bad value
 * leaves the product with the pictures it already had.
 *
 * NOTHING IS REMOVED. `product_images` is the record of what the brand
 * published, and an owner adding their own photographs has not said the
 * brand's are wrong — they stay in the gallery, behind.
 */
export function withAdminImages(
  adminUrls: readonly (string | null | undefined)[] | null | undefined,
  gallery: string[],
): string[] {
  const front: string[] = [];
  for (const raw of adminUrls ?? []) {
    const url = typeof raw === "string" ? raw.trim() : "";
    if (url.startsWith("https://") && !front.includes(url)) front.push(url);
  }
  if (front.length === 0) return gallery;
  return [...front, ...gallery.filter((g) => !front.includes(g))];
}

/**
 * The one-photograph form, kept for the callers that still hold a single
 * address — the bulk photo import and anything reading `admin_image_url`,
 * which migration 0038 keeps equal to the first element of the list.
 */
export function withAdminImage(
  adminUrl: string | null | undefined,
  gallery: string[],
): string[] {
  return withAdminImages([adminUrl], gallery);
}

/** Validate a whole edit before writing anything; restore remains explicit. */
export function parseOverrideChanges(raw:unknown):Partial<Record<OverridableField,string>> {
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("არასწორი ცვლილებები.");
 const entries=Object.entries(raw);
 if(!entries.length||entries.length>OVERRIDABLE_FIELDS.length)throw Error("ცვლილებები არ არის.");
 const out:Partial<Record<OverridableField,string>>={};
 for(const [field,rawValue] of entries){
  if(!FIELD_SET.has(field)||typeof rawValue!=="string")throw Error("დაუშვებელი ველი: "+field);
  const value=rawValue.replace(/\s+/g," ").trim();
  if(!value||value.length>OVERRIDE_MAX)throw Error(field+": მიუთითეთ 1–"+OVERRIDE_MAX+" სიმბოლო ან გამოიყენეთ იმპორტის დაბრუნება.");
  out[field as OverridableField]=value;
 }
 return out;
}
