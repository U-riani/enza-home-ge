/**
 * Reading a column's character, not its contents.
 *
 * The question step 0 has to answer is "can this be shown to a Georgian
 * customer?" — and that is mostly a question about the alphabet. Turkish has
 * six letters no other Latin language uses (ı ğ ş İ Ğ Ş, plus ç ö ü shared
 * with others), so a value carrying them is almost certainly Turkish source
 * text that nobody translated.
 *
 * Pure and data-free: these are the judgements the import will rest on, and a
 * judgement wants a test rather than a comment.
 */

export type Script =
  | "empty"
  | "georgian"
  | "latin"
  | "turkish"
  | "digits"
  | "mixed";

const GEORGIAN = /[Ⴀ-ჿ]/;
const LATIN = /[A-Za-z]/;
/** Letters that only Turkish (among the site's plausible sources) uses. */
const TURKISH = /[ışğİŞĞ]/;
const DIGIT = /[0-9]/;

export function scriptOf(raw: string | null | undefined): Script {
  const value = (raw ?? "").trim();
  if (!value) return "empty";

  const georgian = GEORGIAN.test(value);
  const latin = LATIN.test(value);
  const turkish = TURKISH.test(value);

  if (turkish) return "turkish";
  if (georgian && latin) return "mixed";
  if (georgian) return "georgian";
  if (latin) return "latin";
  if (DIGIT.test(value)) return "digits";
  return "mixed";
}

export type ColumnProfile = {
  /** rows looked at */
  rows: number;
  /** rows with something in them */
  filled: number;
  /** percentage filled, one decimal */
  coverage: number;
  distinct: number;
  byScript: Record<Script, number>;
  /** the commonest values, so a person can judge what a histogram cannot */
  top: { value: string; count: number }[];
  longest: number;
};

/**
 * Profiles one column.
 *
 * `top` is capped because this is a report, not a dump: the point is to see
 * whether the values look like colours, codes or sentences.
 */
export function profileColumn(
  values: (string | null | undefined)[],
  topN = 12,
): ColumnProfile {
  const counts = new Map<string, number>();
  const byScript: Record<Script, number> = {
    empty: 0, georgian: 0, latin: 0, turkish: 0, digits: 0, mixed: 0,
  };
  let filled = 0;
  let longest = 0;

  for (const raw of values) {
    const value = (raw ?? "").trim();
    byScript[scriptOf(value)] += 1;
    if (!value) continue;
    filled += 1;
    longest = Math.max(longest, value.length);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, topN)
    .map(([value, count]) => ({ value, count }));

  return {
    rows: values.length,
    filled,
    coverage: values.length ? Math.round((filled / values.length) * 1000) / 10 : 0,
    distinct: counts.size,
    byScript,
    top,
    longest,
  };
}

export type AttributeEntry = { name: string; value: string };

/**
 * Flattens the ERP's `attributes` jsonb into name/value pairs.
 *
 * The schema says it is an array of objects that MAY carry `attribute_id`,
 * `attribute_name`, `attribute_value` and `attribute_range`, that the array
 * may be empty and that individual values may be null. So everything here is
 * defensive: anything that is not a usable pair is skipped rather than
 * guessed at.
 */
export function attributeEntries(raw: unknown): AttributeEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: AttributeEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name = typeof o.attribute_name === "string" ? o.attribute_name.trim() : "";
    const value = typeof o.attribute_value === "string" ? o.attribute_value.trim() : "";
    if (!name || !value) continue;
    out.push({ name, value });
  }
  return out;
}

export type AttributeProfile = {
  productsWithAny: number;
  totalEntries: number;
  /** the commonest attribute names, with how they are written */
  names: { name: string; count: number; script: Script; sample: string }[];
};

export function profileAttributes(
  rows: { attributes: unknown }[],
  topN = 20,
): AttributeProfile {
  const counts = new Map<string, { count: number; sample: string }>();
  let productsWithAny = 0;
  let totalEntries = 0;

  for (const row of rows) {
    const entries = attributeEntries(row.attributes);
    if (entries.length > 0) productsWithAny += 1;
    totalEntries += entries.length;
    for (const entry of entries) {
      const seen = counts.get(entry.name);
      if (seen) seen.count += 1;
      else counts.set(entry.name, { count: 1, sample: entry.value });
    }
  }

  const names = [...counts.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .slice(0, topN)
    .map(([name, v]) => ({
      name,
      count: v.count,
      script: scriptOf(name),
      sample: v.sample.slice(0, 60),
    }));

  return { productsWithAny, totalEntries, names };
}
