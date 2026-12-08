import { readFileSync } from "node:fs";
import {
  MEDIA_KEYS, MEDIA_SLOTS, checkMediaUrl, cleanOverrides, isOurMediaUrl, isReplaced,
  mediaState, mediaUrl, setActiveMedia,
} from "@/lib/media";
import {
  MEDIA_BUDGET_BYTES, MEDIA_MAX_BYTES, MEDIA_SKIP_BYTES, MEDIA_TARGET_WIDTH,
  attempts, describeSaving, extensionFor, planResize,
} from "@/lib/image-prep";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const FIRST = MEDIA_SLOTS[0];
const BLOB = "https://abc.public.blob.vercel-storage.com/media/x.jpg";

/**
 * Every editorial photograph on this site was a URL written into `src/data`.
 * The owner could not change one without a developer and a deploy.
 *
 * THE RULE THAT MAKES THIS SAFE: until something is uploaded, the site serves
 * exactly the file it served before — the default IS the current URL.
 */
setActiveMedia(null);
check("with no overrides a slot is its own original",
  mediaUrl(FIRST.key), FIRST.defaultUrl);
check("…for every slot",
  MEDIA_SLOTS.filter((s) => mediaUrl(s.key) !== s.defaultUrl), []);
check("…and nothing is marked replaced",
  mediaState().filter((s) => s.replaced), []);

setActiveMedia({ [FIRST.key]: BLOB });
check("an uploaded picture replaces the original", mediaUrl(FIRST.key), BLOB);
check("…and is marked as replaced",
  mediaState().find((s) => s.key === FIRST.key)?.replaced, true);
check("…while every other slot is untouched",
  MEDIA_SLOTS.slice(1).filter((s) => mediaUrl(s.key) !== s.defaultUrl), []);

// ---- what may never reach a page -------------------------------------
check("a blank value is ignored", cleanOverrides({ [FIRST.key]: "   " }), {});
check("…so is a non-https URL",
  cleanOverrides({ [FIRST.key]: "http://example.com/a.jpg" }), {});
check("…and a javascript: URL",
  cleanOverrides({ [FIRST.key]: "javascript:alert(1)" }), {});
check("…and a value that is not a string",
  cleanOverrides({ [FIRST.key]: 42 }), {});
check("a key this site does not draw is dropped",
  cleanOverrides({ "page.nonexistent": BLOB }), {});
check("storing the default again is not an override",
  cleanOverrides({ [FIRST.key]: FIRST.defaultUrl }), {});
check("rubbish instead of a map gives an empty map", cleanOverrides("nope"), {});
check("a valid override survives cleaning",
  cleanOverrides({ [FIRST.key]: BLOB }), { [FIRST.key]: BLOB });

// a broken override must not blank a page
setActiveMedia({ [FIRST.key]: "not a url" });
check("a rejected override leaves the original showing",
  mediaUrl(FIRST.key), FIRST.defaultUrl);

// ---- the registry itself ---------------------------------------------
setActiveMedia(null);
check("every slot has a key, a label, a place and a default",
  MEDIA_SLOTS.filter((s) => !s.key || !s.label || !s.where || !s.defaultUrl), []);
check("keys are unique — a repeat would replace two pictures at once",
  MEDIA_KEYS.length, new Set(MEDIA_KEYS).size);
check("every default is https",
  MEDIA_SLOTS.filter((s) => !s.defaultUrl.startsWith("https://")), []);
check("an unknown key draws nothing rather than throwing",
  mediaUrl("no.such.slot"), "");
check("the About banner the owner asked about is in the list",
  MEDIA_KEYS.includes("page.about.banner"), true);

// ---------------------------------------------------------------------
// item 3 — the browser now uploads the file itself
// ---------------------------------------------------------------------

/**
 * THE PERIMETER. The server never sees the file any more; the browser reports
 * where it landed. Without this check that report is an arbitrary https URL,
 * and a banner on the home page could be pointed at anybody's server.
 */
const STORE = "https://abc123.public.blob.vercel-storage.com";
check("a file this site stored for this slot is accepted",
  isOurMediaUrl(`${STORE}/media/page.about.banner-x7Qz.webp`, "page.about.banner"), true);
check("…including one with no random suffix",
  isOurMediaUrl(`${STORE}/media/page.about.banner.webp`, "page.about.banner"), true);
check("…and one the store named with no extension at all",
  isOurMediaUrl(`${STORE}/media/page.about.banner-x7Qz`, "page.about.banner"), true);
/**
 * A blob URL carries the access level in the host, and a client upload's form
 * is not something the server can observe — demanding `.public.` is what
 * refused the owner's first real upload with no explanation.
 */
check("a private-form host is this store too",
  isOurMediaUrl("https://abc123.private.blob.vercel-storage.com/media/page.about.banner-x.webp",
    "page.about.banner"), true);
check("another slot's file is refused",
  isOurMediaUrl(`${STORE}/media/home.banner.sleep-x7Qz.webp`, "page.about.banner"), false);
check("a longer key is not matched by a shorter one",
  isOurMediaUrl(`${STORE}/media/home.banner.sleepy.webp`, "home.banner.sleep"), false);
check("a lookalike host is refused",
  isOurMediaUrl("https://public.blob.vercel-storage.com.attacker.example/media/page.about.banner.webp",
    "page.about.banner"), false);
check("…and so is any other site",
  isOurMediaUrl("https://example.com/media/page.about.banner.webp", "page.about.banner"), false);
check("…and http",
  isOurMediaUrl(`${STORE.replace("https", "http")}/media/page.about.banner.webp`,
    "page.about.banner"), false);
check("…and rubbish", isOurMediaUrl("not a url", "page.about.banner"), false);
check("a path outside the media folder is refused",
  isOurMediaUrl(`${STORE}/data/page.about.banner.webp`, "page.about.banner"), false);

/** When the environment names the store, no other store will do. */
check("a file in SOMEBODY ELSE'S blob store is refused when we know ours",
  isOurMediaUrl(`${STORE}/media/page.about.banner.webp`, "page.about.banner", "store_zzz999"), false);
check("…and ours is accepted however the id is cased",
  isOurMediaUrl(`${STORE}/media/page.about.banner.webp`, "page.about.banner", "store_ABC123"), true);

/** A refusal has to say which part was wrong — this one could not be fixed blind. */
check("the refusal names the store it saw",
  (checkMediaUrl(`${STORE}/media/page.about.banner.webp`, "page.about.banner", "store_zzz999") as
    { ok: false; reason: string }).reason.includes("abc123"), true);
check("…or the path it saw",
  (checkMediaUrl(`${STORE}/data/x.webp`, "page.about.banner") as
    { ok: false; reason: string }).reason.includes("/data/x.webp"), true);

// ---- what gets shrunk, and what is left alone ------------------------
/**
 * MEASURED: the editorial photographs on the site weigh 70–95 KB, and a
 * phone photograph is 3–8 MB. The resize is what keeps a replacement from
 * being forty times heavier than the picture it replaces.
 */
check("a phone photograph is scaled to the width the site draws",
  planResize({ width: 4032, height: 3024, bytes: 6_000_000, type: "image/jpeg" }),
  {
    resize: true,
    width: MEDIA_TARGET_WIDTH,
    height: Math.round((3024 * MEDIA_TARGET_WIDTH) / 4032),
    why: `4032px → ${MEDIA_TARGET_WIDTH}px`,
  });
check("a heavy picture that is already narrow is re-encoded, not resized",
  planResize({ width: 1600, height: 900, bytes: 6_000_000, type: "image/png" }),
  { resize: true, width: 1600, height: 900, why: "ხელახალი შეკუმშვა" });
check("a picture the size of the ones on the site is left exactly as it is",
  planResize({ width: 1600, height: 900, bytes: 90 * 1024, type: "image/jpeg" }).resize, false);
check("…which is the real measurement: today's banners are 70–95 KB",
  MEDIA_SKIP_BYTES > 95 * 1024, true);
check("the 1.46 MB banner the owner uploaded would NOT be left alone now",
  planResize({ width: 818, height: 1198, bytes: 1_460_000, type: "image/webp" }).resize, true);
check("a format that would lose something is never converted",
  planResize({ width: 4000, height: 3000, bytes: 9_000_000, type: "image/gif" }).resize, false);
check("an image whose size could not be read is left alone",
  planResize({ width: 0, height: 0, bytes: 9_000_000, type: "image/jpeg" }).resize, false);

/**
 * MEASURED on the owner's first real upload: the banner arrived at **1.46 MB
 * for 818×1198**, because the old rule resized only images wider than 2000px
 * and otherwise re-encoded once at a fixed quality — a heavy source with
 * modest dimensions sailed straight through, next to pictures weighing
 * 70–95 KB, in a slot that draws it at about 465×373.
 */
const LADDER = attempts(818, 1198);
check("a modest-sized picture is retried at lower quality, not given up on",
  LADDER.map((a) => a.quality), [0.85, 0.72, 0.62]);
check("…and never re-encoded at a HIGHER quality than one already tried",
  LADDER.every((a, i) => i === 0 || a.quality < LADDER[i - 1].quality), true);
check("…without ever enlarging it", LADDER.every((a) => a.width <= 818), true);
check("…and the last resort still fills the slot on a retina screen",
  LADDER[LADDER.length - 1].width >= 800, true);

const BIG = attempts(4032, 3024);
check("a phone photograph starts by coming down to the site's width",
  BIG[0].width, MEDIA_TARGET_WIDTH);
check("…keeping its proportions", BIG[0].height, Math.round((3024 * MEDIA_TARGET_WIDTH) / 4032));
check("…and only narrows further once quality has gone as far as it should",
  BIG.map((a) => a.width), [MEDIA_TARGET_WIDTH, MEDIA_TARGET_WIDTH, MEDIA_TARGET_WIDTH, 1400, 1100]);
check("no step repeats the one before it",
  new Set(BIG.map((a) => `${a.width}x${a.quality}`)).size, BIG.length);
check("the budget is what a banner may weigh, not a quality knob",
  [MEDIA_BUDGET_BYTES, MEDIA_SKIP_BYTES], [300 * 1024, 300 * 1024]);

/**
 * 🔴 FOUND IN THE OWNER'S OWN UPLOAD: the stored banner began with the bytes
 * `\x89PNG` while being named `.webp`. `canvas.toBlob(…, "image/webp", q)`
 * falls back to PNG when the browser cannot encode WebP, PNG is lossless, so
 * the quality argument did nothing and the picture stayed heavy. The file is
 * now named for what the canvas ACTUALLY produced.
 */
check("a file is named for the format it really is",
  [extensionFor("image/webp"), extensionFor("image/jpeg"), extensionFor("image/png")],
  ["webp", "jpg", "png"]);
check("…and something unrecognisable is not turned into an extension",
  extensionFor("application/octet-stream"), "jpg");

check("the saving is shown in units a person reads",
  describeSaving(2_400_000, 184_320), "2.3 MB → 180 KB");
check("…and a file that did not shrink is not dressed up as one that did",
  describeSaving(90_000, 90_000), "88 KB");

/**
 * The ceiling is written twice — `store/media-store.ts` is server-only and
 * the browser has to know the number to explain a refusal. Two copies of a
 * number drift; this is the thing that notices.
 */
const storeSource = readFileSync("src/lib/store/media-store.ts", "utf8");
check("the browser's size ceiling is the one the store enforces",
  storeSource.includes(`export const MEDIA_MAX_BYTES = ${MEDIA_MAX_BYTES / 1024 / 1024} * 1024 * 1024`),
  true);


// ---------------------------------------------------------------------
// EVERY SLIDER FILE IS MANAGEABLE (owner's request, 2026-11-14)
//
// 🔴 THE DEFECT THIS GUARDS. The home page's hero is twelve slides and the
// admin listed none of them: the registry held the three page banners and the
// seven split banners, so the most prominent photography on the site could
// only be changed by a developer, and the owner had no way to tell that from
// a screen that looked complete.
//
// Counted from the DATA, not from a number typed here, so a thirteenth slide
// added to `hero.ts` without a slot fails this test rather than quietly going
// missing from the admin the way the first twelve did.
// ---------------------------------------------------------------------
import { HERO_SLIDES } from "@/data/hero";
import { DUAL_SLIDER } from "@/data/home";

const keys = new Set(MEDIA_KEYS);

check("every hero slide is listed, both of its files",
  HERO_SLIDES.flatMap((s) => [`home.hero.${s.id}.desktop`, `home.hero.${s.id}.mobile`])
    .filter((k) => !keys.has(k)), []);
check("…which is twelve slides", HERO_SLIDES.length, 12);

check("the dual block's background, panel and every tile are listed",
  ["home.dual.background", "home.dual.left.desktop", "home.dual.left.mobile",
   ...DUAL_SLIDER.tiles.flatMap((_, i) =>
     [`home.dual.tile.${i}.desktop`, `home.dual.tile.${i}.mobile`])]
    .filter((k) => !keys.has(k)), []);

check("a slot's default is the file the site ships with",
  MEDIA_SLOTS.filter((s) => !/^https:\/\/\S+$/.test(s.defaultUrl)).map((s) => s.key), []);
check("no key is used twice", MEDIA_SLOTS.length, keys.size);
check("every row has a heading to sit under",
  MEDIA_SLOTS.filter((s) => !s.group || !s.label || !s.where).map((s) => s.key), []);

// a hero slide's two files must be two different photographs — listing the
// same URL twice would mean one of the rows cannot do anything
check("a slide's desktop and phone files are different pictures",
  HERO_SLIDES.filter((s) => s.desktop === s.mobile).map((s) => s.id), []);

// the blob path is `media/<key>`, so a key that is a prefix of another would
// let one slot's upload satisfy the check for the other
check("no key is a prefix of another",
  MEDIA_KEYS.filter((k) => MEDIA_KEYS.some((o) => o !== k && o.startsWith(`${k}.`))), []);

// ---------------------------------------------------------------------
// THE OVERLAY FOLLOWS THE ARTWORK (owner's decision, 2026-11-14)
//
// 🔴 The owner asked for every text panel to be removed from the twelve hero
// slides. The panels cannot simply be deleted: the Turkish campaign lockup is
// BAKED INTO the published photographs — „ŞEHİRDE ENZA ETKİSİ", „89.990 TL",
// „5.000 TL", a Turkish bank's „Peşin Fiyatına 9 TAKSİT" and a Turkish button
// — and the Georgian panel is what covers it. Verified by opening the files.
//
// So a slide is drawn clean once its photograph is the owner's own, and keeps
// its cover while it is still the Turkish original. These are the two halves
// of that rule.
// ---------------------------------------------------------------------
const HERO_ONE = `home.hero.${HERO_SLIDES[0].id}.desktop`;
const HERO_ONE_MOBILE = `home.hero.${HERO_SLIDES[0].id}.mobile`;

setActiveMedia(null);
check("🔴 the original artwork keeps its cover", isReplaced(HERO_ONE), false);

setActiveMedia({ [HERO_ONE]: BLOB.replace("/media/x.jpg", `/media/${HERO_ONE}.webp`) });
check("🔴 the owner's own photograph is drawn clean", isReplaced(HERO_ONE), true);
check("…and the phone file decides for itself", isReplaced(HERO_ONE_MOBILE), false);

// an override that was refused (not https, not ours, or equal to the default)
// must not be read as „replaced" — that would uncover the Turkish lockup on a
// slide that is still showing it
setActiveMedia({ [HERO_ONE]: "http://example.com/x.jpg" });
check("a refused override does not uncover the lockup", isReplaced(HERO_ONE), false);
setActiveMedia({ [HERO_ONE]: HERO_SLIDES[0].desktop });
check("re-uploading the same original does not count as replaced",
  isReplaced(HERO_ONE), false);
setActiveMedia(null);


console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
