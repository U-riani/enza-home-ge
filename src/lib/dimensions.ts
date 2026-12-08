import type { Dimensions } from "@/data/product-shape";

/**
 * Which measurement row a `product_attributes` key belongs to — and which keys
 * must not reach the product page at all.
 *
 * 🔴 WHY THIS FILE EXISTS (found 2026-11-19, while measuring the catalogue for
 * the GEO/ENG question). Four keys arrive from the ERP in English —
 * `Width mm`, `Height mm`, `Depth mm`, `Weight kg` — and the map in
 * `catalogue.ts` knew none of them, so they fell through to `extra` and the
 * GEORGIAN product page printed them verbatim. Measured on the live
 * catalogue: **1,546 visible products** (48% of the 3,204 on the shop) showed
 * at least one English label, and **492 of them showed a row whose value is
 * `0`** — „Depth mm — 0". Confirmed on the live page
 * `/p/relaxis-headboard-180-4739-gk-16004-anthracite-14672990`.
 *
 * 🔴 AND THE OBVIOUS FIX WOULD HAVE BEEN WORSE. Translating the four keys into
 * the box's own rows looks like the whole answer, and for `Weight kg` it is.
 * For the three LENGTHS the unit in the key is false. The values are the
 * PACKAGE in centimetres, not the product in millimetres, and that is
 * arithmetic rather than opinion:
 *
 *   · „BAMBU ბალიში 035x045" — a 35×45 cm pillow — carries 40 × 10 × 30;
 *   · „TERRI თეთრეულის ნაკრები" carries 35 × 8 × 25 and weighs 1.72 kg.
 *     Read as centimetres that is 7,000 cm³ at 0.25 g/cm³, which is what
 *     compressed textile in a bag weighs. Read as MILLIMETRES it is 7 cm³ at
 *     245 g/cm³ — twelve times lead, denser than any substance on earth.
 *
 * So „Width mm" cannot be shown as the product's width in millimetres, and it
 * cannot be shown as packaging in centimetres either, because no source SAYS
 * centimetres — that is this file's inference from the weights. What is
 * certain is that the three labels are wrong, so they are refused: a Georgian
 * shopper being told a duvet set is 35 mm wide is worse off than one who is
 * told nothing. `Weight kg` stays, because its unit is right and its figures
 * are credible (0.39 kg for a pillow, 38.8 kg for a headboard).
 *
 * Pure and free of `server-only`, so the rules the catalogue rests on can be
 * tested — see `tests/dimensions.test.ts`.
 */

/**
 * Key → the row the product page keeps for it.
 *
 * Normalised (trimmed, inner spaces collapsed, lower-cased) so a key is
 * matched by what it says rather than by how it was typed. Georgian has no
 * letter case, so folding costs the Georgian keys nothing.
 */
const CANONICAL = new Map<string, keyof Dimensions>([
  ["სიმაღლე", "height"],
  ["სიგანე", "width"],
  ["სიღრმე", "depth"],
  ["წონა", "weight"],
  ["ფეხის სიმაღლე", "legHeight"],
  ["დაჯდომის ზომა", "seatSize"],
  ["შეფუთვის ზომა", "packageSize"],
  ["ზომა", "size"],
  // the one English key whose unit is true (see the note above)
  ["weight kg", "weight"],
]);

/**
 * Keys whose LABEL is wrong, so no row of theirs may be drawn.
 *
 * Not „unknown" — unknown keys are kept and shown, which is how „უჯრის
 * ზომები (მმ)" and the other 60-odd Georgian measurements reach the page.
 * These three are known to be mislabelled, which is a different thing and the
 * reason they are listed by name.
 */
const MISLABELLED = new Set(["width mm", "height mm", "depth mm"]);

function normalise(key: string): string {
  return key.trim().replace(/\s+/g, " ").toLowerCase();
}

export type DimensionSlot =
  /** the box has a row of its own for this measurement */
  | { kind: "slot"; slot: keyof Dimensions }
  /** no dedicated row, so it is listed under its own name */
  | { kind: "extra" }
  /** the label lies; show nothing */
  | { kind: "mislabelled" };

export function dimensionSlot(key: string): DimensionSlot {
  const k = normalise(key);
  if (MISLABELLED.has(k)) return { kind: "mislabelled" };
  const slot = CANONICAL.get(k);
  return slot ? { kind: "slot", slot } : { kind: "extra" };
}

/** A bare zero, with or without decimals: `0`, `00`, `0.0`, `0,00`. */
const ZERO = /^0+([.,]0+)?$/;

/**
 * True when the value is not a measurement.
 *
 * A zero length or weight is the ERP saying „nobody measured this", and 1,422
 * such rows are in the catalogue today. Printing „0" states a measurement
 * that was never taken.
 *
 * Deliberately strict: only an empty value or a bare numeric zero. A value
 * that carries its own unit („0 სმ") is left alone, because deciding what a
 * zero means inside a string the ERP composed would be a guess, and no such
 * row exists in the catalogue.
 */
export function isBlankMeasurement(value: string | null | undefined): boolean {
  const v = (value ?? "").trim();
  if (!v) return true;
  return ZERO.test(v);
}
