import { ABOUT_CONTENT } from "@/data/site";
import { DUAL_SLIDER, SPLIT_BANNERS } from "@/data/home";
import { HERO_SLIDES } from "@/data/hero";

/**
 * The editorial photographs the owner may replace without a developer.
 *
 * Every picture on this site that is NOT a product photo — the About banner,
 * the policy pages, the home page's split banners — was a URL written into
 * `src/data`. 64 of them. Changing one meant an edit and a deploy.
 *
 * HOW THIS WORKS, and why it is safe:
 *
 *   · each image gets a stable KEY and keeps its current URL as the DEFAULT,
 *     so until somebody uploads something the site serves exactly the same
 *     file it serves today — byte for byte;
 *   · an override is a single map, loaded once and installed the same way
 *     `setActiveBusinessData` and `setActiveStockMessages` are, on the server
 *     during render and on the client through a provider, so one page cannot
 *     show two different pictures;
 *   · an override that is blank, or not an https URL, is ignored rather than
 *     rendered — a broken value must never leave a page with a dead image.
 *
 * The key is part of the owner's interface: renaming one silently un-replaces
 * a picture they changed, so keys are permanent.
 */

export type MediaSlot = {
  key: string;
  /** what the owner sees in the admin list */
  label: string;
  /** where it appears, so the right file goes in the right place */
  where: string;
  /** what the site shows until something is uploaded */
  defaultUrl: string;
  /** the heading this row is listed under in the admin */
  group: string;
};

/**
 * The home page's own sliders, one slot per FILE.
 *
 * 🔴 EVERY SLIDE IS TWO FILES, and that is why they are listed separately.
 * The hero serves a 1278×600 landscape from `sm` up and a 662×662 SQUARE on
 * phones — a different photograph, not a crop of the same one. An owner who
 * replaced only the first would change the site on desktop and leave every
 * phone showing the old campaign, with nothing on any screen saying so.
 *
 * The slides were missing from the admin entirely until the owner asked for
 * them (2026-11-14): the registry held the three page banners and the seven
 * split banners, so twelve slides — the most prominent photography on the
 * site — could only be changed by a developer.
 */
const HERO_FILES: MediaSlot[] = HERO_SLIDES.flatMap((slide, i) => [
  {
    key: `home.hero.${slide.id}.desktop`,
    label: `სლაიდი ${i + 1}: ${slide.name} — დიდი ეკრანი`,
    where: "/ — მთავარი სლაიდერი",
    defaultUrl: slide.desktop,
    group: "მთავარი სლაიდერი",
  },
  {
    key: `home.hero.${slide.id}.mobile`,
    label: `სლაიდი ${i + 1}: ${slide.name} — ტელეფონი (კვადრატი)`,
    where: "/ — მთავარი სლაიდერი",
    defaultUrl: slide.mobile,
    group: "მთავარი სლაიდერი",
  },
]);

const DUAL_FILES: MediaSlot[] = [
  {
    key: "home.dual.background",
    label: "ორმაგი ბლოკი — ფონი",
    where: "/ — სეზონის საუკეთესოები",
    defaultUrl: DUAL_SLIDER.backgroundImage,
    group: "მთავარი — ორმაგი ბლოკი",
  },
  {
    key: "home.dual.left.desktop",
    label: `${DUAL_SLIDER.left.title} — დიდი ეკრანი`,
    where: "/ — სეზონის საუკეთესოები",
    defaultUrl: DUAL_SLIDER.left.image,
    group: "მთავარი — ორმაგი ბლოკი",
  },
  {
    key: "home.dual.left.mobile",
    label: `${DUAL_SLIDER.left.title} — ტელეფონი`,
    where: "/ — სეზონის საუკეთესოები",
    defaultUrl: DUAL_SLIDER.left.mobile,
    group: "მთავარი — ორმაგი ბლოკი",
  },
  ...DUAL_SLIDER.tiles.flatMap((tile, i) => [
    {
      key: `home.dual.tile.${i}.desktop`,
      label: `ფილა ${i + 1}: ${tile.label} — დიდი ეკრანი`,
      where: "/ — სეზონის საუკეთესოები",
      defaultUrl: tile.image,
      group: "მთავარი — ორმაგი ბლოკი",
    },
    {
      key: `home.dual.tile.${i}.mobile`,
      label: `ფილა ${i + 1}: ${tile.label} — ტელეფონი`,
      where: "/ — სეზონის საუკეთესოები",
      defaultUrl: tile.mobile,
      group: "მთავარი — ორმაგი ბლოკი",
    },
  ]),
];

export const MEDIA_SLOTS: MediaSlot[] = [
  // the sliders first: they are the first thing a visitor sees, and they were
  // the ones missing from this screen
  ...HERO_FILES,
  ...DUAL_FILES,
  ...Object.values(SPLIT_BANNERS).map((b) => ({
    key: `home.banner.${b.id}`,
    label: `${b.title}`,
    where: "/",
    defaultUrl: b.image,
    group: "მთავარი — ორმაგი ბანერები",
  })),
  {
    key: "page.about.banner",
    label: "ჩვენ შესახებ — ბანერი",
    where: "/about",
    defaultUrl: ABOUT_CONTENT.banner,
    group: "გვერდების ბანერები",
  },
  {
    key: "page.delivery.banner",
    label: "მიწოდების პოლიტიკა — ბანერი",
    where: "/delivery-policy",
    defaultUrl:
      "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/06/24/233f5900-066e-4d0a-828e-5343fcee515a.png",
    group: "გვერდების ბანერები",
  },
  {
    key: "page.returns.banner",
    label: "დაბრუნების პოლიტიკა — ბანერი",
    where: "/return-policy",
    defaultUrl:
      "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/06/13/e534ab59-cb9b-4059-a734-8387c2deda53.jpg",
    group: "გვერდების ბანერები",
  },
];

export const MEDIA_KEYS = MEDIA_SLOTS.map((s) => s.key);

/** The overrides as stored: key → https URL. */
export type MediaOverrides = Record<string, string>;

const DEFAULTS: Record<string, string> = Object.fromEntries(
  MEDIA_SLOTS.map((s) => [s.key, s.defaultUrl]),
);

let active: MediaOverrides = {};

/**
 * Keeps only what can actually be rendered: a known key, and an https URL.
 *
 * An unknown key is dropped rather than kept — it would be a slot that no
 * longer exists, and carrying it would quietly grow the stored map for ever.
 */
export function cleanOverrides(raw: unknown): MediaOverrides {
  const out: MediaOverrides = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!DEFAULTS[key]) continue;
    const url = typeof value === "string" ? value.trim() : "";
    if (!/^https:\/\/\S+$/.test(url)) continue;
    if (url === DEFAULTS[key]) continue; // the default is not an override
    out[key] = url;
  }
  return out;
}

/**
 * Whether a URL is a file this site itself stored for this slot (item 3).
 *
 * The browser uploads straight to the blob store and then TELLS the server
 * where the file landed, so the server never sees the file. That makes this
 * the whole perimeter: without it, "where the file landed" is an arbitrary
 * https URL and a banner on the home page could point at anybody's server.
 *
 * 🔴 It must also be EXACT and EXPLAIN ITSELF. The first version demanded a
 * `.public.` host and refused everything else with „მისამართი ამ საცავს არ
 * ეკუთვნის" and no detail — which is what the owner hit on the first real
 * upload, with no way to tell which part was wrong. A blob URL is
 * `https://<store-id>.<public|private>.blob.vercel-storage.com/<pathname>`,
 * the store id is the token's own id in lower case (verified: token id
 * `EUerHVo3K7pIKUcF` → host `euerhvo3k7pikucf`), and both access forms exist.
 */
export type MediaUrlCheck = { ok: true } | { ok: false; reason: string };

export function checkMediaUrl(url: string, key: string, storeId?: string): MediaUrlCheck {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: "ეს მისამართი არ არის" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: `https არ არის: ${parsed.protocol}` };
  }

  const host = parsed.hostname.toLowerCase();
  const shape = /^([a-z0-9-]+)\.(public|private)\.blob\.vercel-storage\.com$/.exec(host);
  if (!shape) {
    return { ok: false, reason: `ჰოსტი Vercel Blob-ის არ არის: ${host}` };
  }
  // when the store is named in the environment, nothing else will do
  const want = (storeId ?? "").trim().replace(/^store_/i, "").toLowerCase();
  if (want && shape[1] !== want) {
    return { ok: false, reason: `სხვა საცავია: ${shape[1]} (მოსალოდნელი ${want})` };
  }

  /**
   * `media/<key>.webp`, or `media/<key>-<random>` once the store adds its
   * suffix. Compared as strings rather than as a pattern: the keys contain
   * dots, and a key put into a regex both matches too much and lets a pattern
   * in.
   */
  const prefix = `/media/${key}`;
  const path = decodeURIComponent(parsed.pathname);
  if (!path.startsWith(prefix)) {
    return { ok: false, reason: `სხვა ველის ფაილია: ${path}` };
  }
  const rest = path.slice(prefix.length);
  if (rest && !rest.startsWith(".") && !rest.startsWith("-")) {
    return { ok: false, reason: `სხვა ველის ფაილია: ${path}` };
  }
  return { ok: true };
}

export function isOurMediaUrl(url: string, key: string, storeId?: string): boolean {
  return checkMediaUrl(url, key, storeId).ok;
}

export function setActiveMedia(overrides: MediaOverrides | null): void {
  active = cleanOverrides(overrides);
}

/**
 * The picture to draw for a slot.
 *
 * An unknown key returns the empty string rather than throwing: a typo in a
 * component must not take a page down, and an empty `src` is visible in
 * review while a crash on a live page is not.
 */
export function mediaUrl(key: string): string {
  return active[key] ?? DEFAULTS[key] ?? "";
}

/**
 * Whether this slot is showing a file the owner uploaded, rather than the
 * artwork the site shipped with.
 *
 * 🔴 WHAT THIS IS FOR, and it is not cosmetic. The home page's twelve hero
 * slides are the Turkish reference's own artwork, and the Turkish campaign
 * lockup is BAKED INTO THE PHOTOGRAPH — „ŞEHİRDE ENZA ETKİSİ", lira prices
 * („89.990 TL", „5.000 TL"), a Turkish bank's instalment offer (Garanti BBVA,
 * „Peşin Fiyatına 9 TAKSİT") and a Turkish button („Keşfedin", „İNCELE").
 * The Georgian panel laid over each slide is what COVERS that.
 *
 * So the panel cannot simply be deleted: deleting it does not give a clean
 * photograph, it reveals Turkish prices and another country's bank offer on
 * the front page. The panel therefore follows the artwork — a slide the owner
 * has replaced with their own photograph is drawn clean, with no overlay at
 * all, and a slide still on the original keeps the cover it needs.
 */
export function isReplaced(key: string): boolean {
  return Boolean(active[key]);
}

/** What the admin screen lists: every slot with its current state. */
export function mediaState(): (MediaSlot & { url: string; replaced: boolean })[] {
  return MEDIA_SLOTS.map((slot) => ({
    ...slot,
    url: mediaUrl(slot.key),
    replaced: Boolean(active[slot.key]),
  }));
}
