import { dimensionSlot, isBlankMeasurement } from "@/lib/dimensions";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * MEASURED on the live catalogue, 2026-11-19: four keys reach
 * `product_attributes` in English, and the product page printed all four
 * verbatim on **1,546 of the 3,204 visible products** — 492 of them with a
 * value of `0`.
 */
check("the catalogue's own Georgian measurements keep their rows",
  ["სიმაღლე", "სიგანე", "სიღრმე", "წონა", "ფეხის სიმაღლე", "ზომა"]
    .map((k) => dimensionSlot(k)),
  [{ kind: "slot", slot: "height" }, { kind: "slot", slot: "width" },
   { kind: "slot", slot: "depth" }, { kind: "slot", slot: "weight" },
   { kind: "slot", slot: "legHeight" }, { kind: "slot", slot: "size" }]);

/** The one English key whose unit is true. */
check("„Weight kg\" is the weight row", dimensionSlot("Weight kg"),
  { kind: "slot", slot: "weight" });
check("…however it is typed", [dimensionSlot("weight  kg"), dimensionSlot(" WEIGHT KG ")],
  [{ kind: "slot", slot: "weight" }, { kind: "slot", slot: "weight" }]);

/**
 * 🔴 The three lengths are refused, and this is the assertion that matters:
 * mapping them into the width/height/depth rows would print „35 მმ" for a
 * duvet set whose 35 is centimetres of PACKAGING. The weights prove it —
 * 35×8×25 mm at 1.72 kg would be 245 g/cm³, denser than any real substance.
 */
check("the three mislabelled lengths reach no row at all",
  ["Width mm", "Height mm", "Depth mm"].map((k) => dimensionSlot(k).kind),
  ["mislabelled", "mislabelled", "mislabelled"]);
check("…and refusing them is not a wildcard on English",
  dimensionSlot("Assembly").kind, "extra");

/** Unknown is not the same as wrong: an unlisted Georgian key is still shown. */
check("a Georgian measurement nobody mapped is kept and labelled",
  [dimensionSlot("უჯრის ზომები (მმ)"), dimensionSlot("დასაშვები დატვირთვა (კგ)")]
    .map((d) => d.kind),
  ["extra", "extra"]);

/** 1,422 rows in the catalogue say zero, which means „never measured". */
check("a bare zero is not a measurement",
  ["", "   ", "0", "00", "0.0", "0,00"].map((v) => isBlankMeasurement(v)),
  [true, true, true, true, true, true]);
check("…and null is not either",
  [isBlankMeasurement(null), isBlankMeasurement(undefined)], [true, true]);
check("a real figure survives",
  ["35", "0.39", "1800", "38.8", "195x215"].map((v) => isBlankMeasurement(v)),
  [false, false, false, false, false]);
/** Strict on purpose: see the note in lib/dimensions.ts. */
check("a zero carrying its own unit is left alone, not guessed at",
  isBlankMeasurement("0 სმ"), false);

console.log(`dimensions: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
