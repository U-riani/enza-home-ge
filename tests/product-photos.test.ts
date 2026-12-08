import {
  addPhoto, cleanIncoming, describeChange, imageListProblem, makeMain,
  movePhoto, PHOTO_MAX, PHOTO_MESSAGES, PHOTO_URL_MAX, photoList, photoProblem,
  removePhoto, samePhotos,
} from "@/lib/product-photos";
import { withAdminImage, withAdminImages } from "@/lib/overrides";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const A = "https://blob.example.com/a.jpg";
const B = "https://blob.example.com/b.jpg";
const C = "https://blob.example.com/c.jpg";

// ----------------------------------------------------------- one address
check("an https address is accepted", photoProblem(A), null);
check("http is refused", photoProblem("http://x/y.jpg"), PHOTO_MESSAGES.notHttps);
check("a bare host with no path is still a URL", photoProblem("https://x"), null);
check("…but `https://` alone is not", photoProblem("https://"), PHOTO_MESSAGES.notHttps);
check("…nor is `https://` with a space", photoProblem("https:// x"), PHOTO_MESSAGES.notHttps);
check("an empty box is empty, not malformed", photoProblem("  "), PHOTO_MESSAGES.empty);
check("a non-string is empty too", photoProblem(null), PHOTO_MESSAGES.empty);
check("surrounding space is trimmed before judging", photoProblem(`  ${A}  `), null);
check("an address past the column's ceiling is refused",
  photoProblem(`https://x/${"y".repeat(PHOTO_URL_MAX)}`), PHOTO_MESSAGES.tooLong);
check("…and one exactly at the ceiling is not",
  photoProblem(`https://x/${"y".repeat(PHOTO_URL_MAX - 10)}`), null);

// ------------------------------------------------------- reading the row
check("the stored array is the list", photoList([A, B], null), [A, B]);
check("a row read BEFORE migration 0038 falls back to the single photograph",
  photoList(undefined, A), [A]);
check("…and the array wins when both are present", photoList([B], A), [B]);
check("no photographs at all is an empty list", photoList(undefined, null), []);
check("rubbish in the column is ignored rather than rendered",
  photoList([A, "ftp://x/y", 7, null, B], null), [A, B]);
check("…and a duplicate stored by any other path is collapsed",
  photoList([A, A, B], null), [A, B]);

// -------------------------------------------------------------- staging
check("adding appends", addPhoto([A], B), { list: [A, B], error: null });
check("…the first one added is the main shot", addPhoto([], A).list[0], A);
check("the same picture twice is refused",
  addPhoto([A], A), { list: [A], error: PHOTO_MESSAGES.duplicate });
check("a bad address never enters the list",
  addPhoto([A], "nope"), { list: [A], error: PHOTO_MESSAGES.notHttps });
const full = Array.from({ length: PHOTO_MAX }, (_, i) => `https://x/${i}.jpg`);
check("the gallery has a ceiling",
  addPhoto(full, "https://x/extra.jpg"), { list: full, error: PHOTO_MESSAGES.full });
check("…and the ceiling is the column's own", full.length, PHOTO_MAX);

check("removing takes exactly one", removePhoto([A, B, C], 1), [A, C]);
check("…removing the first promotes the second", removePhoto([A, B, C], 0)[0], B);
check("an index nobody has changes nothing", removePhoto([A, B], 5), [A, B]);
check("…and neither does a negative one", removePhoto([A, B], -1), [A, B]);

check("moving right swaps with the next", movePhoto([A, B, C], 0, 1), [B, A, C]);
check("moving left swaps with the previous", movePhoto([A, B, C], 2, -1), [A, C, B]);
check("the first cannot move left", movePhoto([A, B], 0, -1), [A, B]);
check("the last cannot move right", movePhoto([A, B], 1, 1), [A, B]);

check("promoting puts one in front and keeps the rest in order",
  makeMain([A, B, C], 2), [C, A, B]);
check("promoting the first changes nothing", makeMain([A, B], 0), [A, B]);

check("an untouched list is unchanged", samePhotos([A, B], [A, B]), true);
check("…order is part of the list", samePhotos([A, B], [B, A]), false);
check("…and so is length", samePhotos([A], [A, B]), false);

// ------------------------------------------------ what the button promises
check("nothing staged says nothing", describeChange([A], [A]), null);
check("an addition is counted", describeChange([A], [A, B]), "გამოსაქვეყნებელია: 1 დაემატა.");
check("a removal is counted", describeChange([A, B], [A]), "გამოსაქვეყნებელია: 1 წაიშალა.");
check("both at once are counted together",
  describeChange([A, B], [A, C]), "გამოსაქვეყნებელია: 1 დაემატა, 1 წაიშალა.");
check("a pure reorder is named, not counted",
  describeChange([A, B], [B, A]), "გამოსაქვეყნებელია: რიგი შეიცვალა.");
check("emptying the gallery is a removal",
  describeChange([A, B], []), "გამოსაქვეყნებელია: 2 წაიშალა.");

// ------------------------------------------------------- the server's own
check("a well-formed list is accepted", imageListProblem([A, B]), null);
check("an empty list is accepted: it means use the catalogue photographs",
  imageListProblem([]), null);
check("anything that is not a list is refused", imageListProblem({ 0: A }), "არასწორი მოთხოვნა.");
check("a browser that skipped the duplicate check does not",
  imageListProblem([A, A]), PHOTO_MESSAGES.duplicate);
check("…nor one that sent http", imageListProblem([A, "http://x/y.jpg"]), PHOTO_MESSAGES.notHttps);
check("…nor one that sent more than the ceiling",
  imageListProblem([...full, "https://x/extra.jpg"]), PHOTO_MESSAGES.full);
// the route cleans before it judges, so a number arrives as the text "7"
check("…nor one that sent a number",
  imageListProblem(cleanIncoming([A, 7])), PHOTO_MESSAGES.notHttps);
check("…and an element that is not text at all is refused as empty",
  imageListProblem([A, 7]), PHOTO_MESSAGES.empty);
check("incoming values are trimmed, not re-ordered",
  cleanIncoming([` ${B} `, A]), [B, A]);
check("…and a non-array arrives as nothing", cleanIncoming("nope"), []);

/**
 * THE RULE THE SHOP IS BUILT ON: a hand-set photograph goes in FRONT of what
 * the brand published, and removes none of it.
 */
const PUBLISHED = ["https://cdn.enza/1.jpg", "https://cdn.enza/2.jpg"];
check("with no hand-set photographs the gallery is the brand's",
  withAdminImages([], PUBLISHED), PUBLISHED);
check("…and so it is for a null column", withAdminImages(null, PUBLISHED), PUBLISHED);
check("hand-set photographs come first, in their order",
  withAdminImages([A, B], PUBLISHED), [A, B, ...PUBLISHED]);
check("nothing the brand published is dropped",
  withAdminImages([A, B], PUBLISHED).length, 4);
check("a published address promoted by hand is MOVED, not repeated",
  withAdminImages([PUBLISHED[1]], PUBLISHED), [PUBLISHED[1], PUBLISHED[0]]);
check("…and the same twice is one picture",
  withAdminImages([A, A], PUBLISHED), [A, ...PUBLISHED]);
check("a bad value leaves the product with the pictures it had",
  withAdminImages(["ftp://x/y"], PUBLISHED), PUBLISHED);
check("the one-photograph form still works", withAdminImage(A, PUBLISHED), [A, ...PUBLISHED]);
check("…and a null one changes nothing", withAdminImage(null, PUBLISHED), PUBLISHED);

/**
 * THE WHOLE JOURNEY: an owner opens a product with one photograph, uploads
 * three more, drops one, promotes another, and publishes once.
 */
let staged = photoList(undefined, A);          // before 0038: one photograph
staged = addPhoto(staged, B).list;
staged = addPhoto(staged, C).list;
staged = addPhoto(staged, "https://x/d.jpg").list;
check("four photographs staged", staged.length, 4);
staged = removePhoto(staged, 1);               // drop B
staged = makeMain(staged, 1);                  // promote the one that was C
check("the list the owner publishes", staged, [C, A, "https://x/d.jpg"]);
check("…is accepted by the route", imageListProblem(staged), null);
check("…is a change", samePhotos([A], staged), false);
check("…and the shop draws it ahead of the catalogue's",
  withAdminImages(staged, PUBLISHED)[0], C);

console.log(`\nproduct photos: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
