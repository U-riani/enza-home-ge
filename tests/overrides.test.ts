import {
  OVERRIDABLE_FIELDS, OVERRIDE_MAX, applyOverrides, cleanOverrideMap, parseOverrideChanges,
  makeOverride, overrideDrift, withAdminImage,
} from "@/lib/overrides";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const BASE = {
  name_ka: "დივანი PARMA",
  subtitle_ka: "სამადგილიანი",
  colour_ka: "ცისფერი",
  size: null,
  description_ka: null,
};

const one = (field: string, value: string, base: string | null = null) => ({
  [field]: { value, base, at: "2026-10-23T10:00:00.000Z", by: "admin" },
});

/**
 * THE RULE THIS WHOLE LAYER EXISTS FOR: a correction written into a base
 * column survives only until the next Excel Product Master upload, because
 * `apply_product_master` replaces every field whose cell is not empty. So
 * corrections live where no importer writes, and this is the one place the
 * two are merged.
 */
check("with no corrections a product is exactly what the importers wrote",
  applyOverrides(BASE, {}), BASE);
check("…and an absent map changes nothing", applyOverrides(BASE, null), BASE);
check("…and so does rubbish", applyOverrides(BASE, "nope"), BASE);

check("a correction wins over the imported value",
  applyOverrides(BASE, one("colour_ka", "ლურჯი")).colour_ka, "ლურჯი");
check("…and leaves every other field alone",
  applyOverrides(BASE, one("colour_ka", "ლურჯი")).name_ka, BASE.name_ka);
check("a field the importers left empty can be filled by hand",
  applyOverrides(BASE, one("size", "070x120")).size, "070x120");
check("…which is the owner's own example — size has no other home yet",
  OVERRIDABLE_FIELDS.includes("size"), true);

// ---- what may never be stored ----------------------------------------
check("a field nothing renders is refused",
  cleanOverrideMap(one("is_visible", "false")), {});
check("…so is a blank value", cleanOverrideMap(one("colour_ka", "   ")), {});
check("…and one longer than a page can show",
  cleanOverrideMap(one("colour_ka", "ა".repeat(OVERRIDE_MAX + 1))), {});
check("…and an entry that is not an object",
  cleanOverrideMap({ colour_ka: "ლურჯი" }), {});
check("a value is trimmed, not stored with its spaces",
  cleanOverrideMap(one("colour_ka", "  ლურჯი  ")).colour_ka?.value, "ლურჯი");
check("every overridable field is accepted",
  OVERRIDABLE_FIELDS.filter((f) => !cleanOverrideMap(one(f, "x"))[f]), []);

// ---- drift: the owner asked not to be left with a black box ----------
/**
 * The correction keeps winning. The screen has to be able to say "the ERP
 * changed this, your version still applies" — which is only possible because
 * each override remembers the value it replaced.
 */
const WITH_BASE = one("colour_ka", "ლურჯი", "ცისფერი");

check("nothing has drifted while the base is unchanged",
  overrideDrift(WITH_BASE, BASE), []);
check("a changed base is reported",
  overrideDrift(WITH_BASE, { ...BASE, colour_ka: "მწვანე" }),
  [{ field: "colour_ka", was: "ცისფერი", now: "მწვანე", showing: "ლურჯი" }]);
check("…and the site keeps showing the person's value",
  applyOverrides({ ...BASE, colour_ka: "მწვანე" }, WITH_BASE).colour_ka, "ლურჯი");
check("an import that emptied the field is drift too",
  overrideDrift(WITH_BASE, { ...BASE, colour_ka: null })[0]?.now, null);
check("a base that was null and is still null has not drifted",
  overrideDrift(one("size", "070x120", null), BASE), []);
check("…but filling it from the ERP is drift worth telling someone about",
  overrideDrift(one("size", "070x120", null), { ...BASE, size: "060x120" }).length, 1);

// ---- the stored shape -------------------------------------------------
const made = makeOverride("  ლურჯი ", "ცისფერი", "admin", new Date("2026-10-23T10:00:00Z"));
check("a new correction records what it replaced", made.base, "ცისფერი");
check("…who made it", made.by, "admin");
check("…when", made.at, "2026-10-23T10:00:00.000Z");
check("…and the trimmed value", made.value, "ლურჯი");
check("it survives a round trip through cleaning",
  cleanOverrideMap({ colour_ka: made }).colour_ka, made);

// --------------------------------------------------------------- photographs
const GALLERY = ["https://cdn/a.jpg", "https://cdn/b.jpg"];

check("no hand-set photo leaves the gallery exactly as it was",
  withAdminImage(null, GALLERY), GALLERY);
check("…and so does an empty one", withAdminImage("", GALLERY), GALLERY);
check("a hand-set photo goes in front",
  withAdminImage("https://blob/x.webp", GALLERY),
  ["https://blob/x.webp", ...GALLERY]);
check("promoting a photo already in the gallery MOVES it, never repeats it",
  withAdminImage("https://cdn/b.jpg", GALLERY),
  ["https://cdn/b.jpg", "https://cdn/a.jpg"]);
check("a product with no catalogue photos still shows the hand-set one",
  withAdminImage("https://blob/x.webp", []), ["https://blob/x.webp"]);
check("whitespace around a pasted address is not a different URL",
  withAdminImage("  https://blob/x.webp  ", []), ["https://blob/x.webp"]);
/**
 * A value that is not https is IGNORED rather than rendered: the column has a
 * check constraint, but a page that drew `javascript:` or a bare host because
 * one row slipped through is not a risk worth taking for a product photo.
 */
check("http is refused", withAdminImage("http://cdn/x.jpg", GALLERY), GALLERY);
check("a javascript: value is refused",
  withAdminImage("javascript:alert(1)", GALLERY), GALLERY);

check("batch edit validates multiple allowed fields",parseOverrideChanges({name_ka:"  Bed  ",size:"160x200"}),{name_ka:"Bed",size:"160x200"});
function refuses(raw:unknown){try{parseOverrideChanges(raw);return false;}catch{return true;}}
check("batch edit refuses an unknown field",refuses({name_ka:"Bed",is_visible:"true"}),true);
check("batch edit does not silently clear or truncate a value",refuses({name_ka:""}),true);
check("batch edit refuses oversized corrections",refuses({size:"x".repeat(OVERRIDE_MAX+1)}),true);
console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
