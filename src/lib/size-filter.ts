/**
 * Which of the catalogue's size strings a customer can filter by.
 *
 * MEASURED on the live shop, 2026-12-03: of 3,288 visible products **886
 * carry a size** and they spell it **160 different ways**. Those 160 strings
 * are not one kind of thing:
 *
 *   · 571 products say a plain pair — „160x200", „50x70", „400x400" — in 45
 *     distinct values. This is a mattress, a duvet cover, a pillow or a rug,
 *     and it is the only kind of size anybody filters a furniture shop by;
 *   · 315 products say something else entirely: a letter („M", „XL"), a shoe
 *     range („36-38"), a bed WORD („ერთადგილიანი", „Double", „QUEEN"), a bare
 *     number („160", „180") or a piece of furniture's three millimetre
 *     dimensions („1860x1080x380 მმ / 390x700x500 მმ").
 *
 * So this module answers one question — IS THIS A SIZE SOMEBODY WOULD TICK? —
 * and answers "no" generously. The alternative was a filter whose list mixed
 * „XL" with „2200x950x650" and offered both to someone shopping for a
 * mattress, which is the same mistake `colourFamily` exists to avoid: sixty
 * chips, four products each, nobody's question answered.
 *
 * 🔴 A THREE-PART DIMENSION IS NOT A SIZE. „900x900x1100" is a table in
 * millimetres and it contains „900x900"; reading a pair out of it would put a
 * chip called „900x900" in the filter and file a dining table under it. Any
 * string with a third dimension, a slash or a star is refused outright rather
 * than mined for the pair inside it.
 */

/** A pair of two- or three-digit numbers, the only shape we accept. */
const PAIR = /(\d{2,3})\s*[x×Xх]\s*(\d{2,3})/g;

/** A third dimension, which means these are object dimensions, not a size. */
const TRIPLE = /\d+\s*[x×Xх]\s*\d+\s*[x×Xх]\s*\d+/;

/** Several measurements in one cell, or a compound nobody can tick. */
const COMPOUND = /[/*,;+]|\bდა\b/;

/** Millimetres are how this catalogue writes furniture, never bed linen. */
const MILLIMETRES = /\b(მმ|mm)\b/i;

/** Narrower than any real bed, wider than any real rug. */
const MIN = 20;
const MAX = 400;

/**
 * The canonical form of a size, or null when the string is not one.
 *
 * Normalising matters as much as accepting: the catalogue writes the same
 * size as „90x190", „090x190 სმ" and „ერთადგილიანი 090x190 სმ", and until
 * these collapse onto one value the filter offers the same bed three times
 * and each chip finds a third of the products.
 */
export function sizeValue(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  if (TRIPLE.test(s) || COMPOUND.test(s) || MILLIMETRES.test(s)) return null;

  const found: string[] = [];
  for (const m of s.matchAll(PAIR)) {
    const a = Number(m[1]), b = Number(m[2]);
    if (a < MIN || a > MAX || b < MIN || b > MAX) return null;
    found.push(`${a}x${b}`);
  }
  // exactly one, so „ერთადგილიანი 90x190 სმ" resolves and anything carrying
  // two unrelated pairs is left alone rather than guessed at
  if (found.length !== 1) return null;
  return found[0];
}

/** True when a product's size string is one the filter can offer. */
export function isFilterableSize(raw: string | null | undefined): boolean {
  return sizeValue(raw) !== null;
}

/**
 * Sizes read in size order, not by popularity.
 *
 * Colours are listed commonest-first because „which colours does the shop
 * have" is a browsing question. A size is a lookup: somebody knows they need
 * 160x200 and wants to find it in the list, so the list runs small to large
 * the way a size list always does.
 */
export function compareSizes(a: string, b: string): number {
  const [aw, ah] = a.split("x").map(Number);
  const [bw, bh] = b.split("x").map(Number);
  return aw - bw || ah - bh || a.localeCompare(b);
}

/**
 * Which of the two sources a product's filterable size comes from.
 *
 * The published attribute wins by default. Explicit variant sizes and manual
 * corrections opt into own-label precedence with preferOwn. The filter has to agree with
 * the page, so it resolves the same way — and this is a pure function so the
 * precedence is pinned by a test rather than by a comment inside a database
 * reader.
 *
 * `attribute` is the published measurement, already checked for blanks by the
 * caller; `own` is the row's own `size`, with any hand correction merged in.
 */
export function resolveSizeName(
  attribute: string | null | undefined,
  own: string | null | undefined,
  preferOwn = false,
): string | null {
  const o = (own ?? "").trim();
  const a = (attribute ?? "").trim();
  return (preferOwn ? o || a : a || o) || null;
}
