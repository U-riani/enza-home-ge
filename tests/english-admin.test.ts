import {
  cleanEnglish, ENGLISH_FIELDS, ENGLISH_MAX, englishProgress, GEORGIAN_TWIN,
  isEnglishField,
} from "@/lib/english";
import { OVERRIDABLE_FIELDS } from "@/lib/overrides";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

/**
 * Phase 3 of the owner's GEO/ENG request: the panel is Georgian, and it needed
 * a place to TYPE English. Migration 0036 gave the database the columns; until
 * this screen existed every one of them could only ever be NULL.
 */
check("the four fields a person types, and nothing else",
  ENGLISH_FIELDS, ["name_en", "subtitle_en", "description_en", "badge_en"]);
check("anything else is refused before it reaches the database",
  ["name_en", "colour_en", "name_ka", "id", "", "features_en"].map(isEnglishField),
  [true, false, false, false, false, false]);
/** Each one must name a real Georgian field, or the panel shows an empty source. */
check("every English field is the translation of an overridable Georgian one",
  ENGLISH_FIELDS.every((f) => (OVERRIDABLE_FIELDS as readonly string[]).includes(GEORGIAN_TWIN[f])),
  true);

/**
 * 🔴 EMPTY MUST BECOME NULL. The storefront falls back to Georgian when the
 * English is missing, and „missing" means NULL — an empty string stored
 * instead would satisfy „there is English" and render as nothing. Migration
 * 0036 refuses a blank with a check constraint, so a form that sent `""`
 * would not merely look wrong, it would fail to save at all.
 */
check("an empty box clears the translation rather than storing nothing",
  ["", "   ", "\n\n", "\t"].map((raw) => cleanEnglish("name_en", raw)),
  [null, null, null, null]);
check("a value is stored trimmed, as the shop will show it",
  cleanEnglish("name_en", "  ALVA Desk  "), "ALVA Desk");
check("a one-line field cannot hold a newline",
  cleanEnglish("name_en", "ALVA\nDesk"), "ALVA Desk");
/** A description is prose: its paragraphs are content. */
check("the description keeps its paragraphs",
  cleanEnglish("description_en", "First line.\n\nSecond line."), "First line.\n\nSecond line.");
check("…but not a runaway stack of blank lines",
  cleanEnglish("description_en", "a\n\n\n\n\nb"), "a\n\nb");
check("a paste longer than the field is cut, not refused",
  cleanEnglish("name_en", "x".repeat(400))?.length, ENGLISH_MAX.name_en);
check("anything that is not text is treated as empty",
  [cleanEnglish("name_en", null), cleanEnglish("name_en", 42), cleanEnglish("name_en", {})],
  [null, null, null]);

/**
 * „Nothing to translate" is its own answer: 2,604 of 3,204 products have no
 * subtitle, and a field with no Georgian behind it is not an untranslated one.
 */
check("progress counts only the fields that have Georgian text",
  englishProgress(
    { name_en: "მატრასი", subtitle_en: null, description_en: "აღწერა", badge_en: "" },
    { name_en: "Mattress", subtitle_en: null, description_en: null, badge_en: null }),
  { translated: 1, translatable: 2 });
check("a fully translated product says so",
  englishProgress({ name_en: "მატრასი" }, { name_en: "Mattress" }),
  { translated: 1, translatable: 1 });
check("a product with no Georgian text at all has nothing to translate",
  englishProgress({}, {}), { translated: 0, translatable: 0 });
check("a blank English value does not count as translated",
  englishProgress({ name_en: "მატრასი" }, { name_en: "   " }),
  { translated: 0, translatable: 1 });

console.log(`english-admin: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
