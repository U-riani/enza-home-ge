/**
 * Homepage hero — a localized copy of the reference slider.
 *
 * The reference (https://www.enzahome.com.tr/) bakes its whole campaign lockup
 * into the artwork: every slide's `hero-slider__textarea` is empty. The
 * photography therefore has to stay exactly as published — same file, same
 * crop, same container — while the Turkish copy and lira values are covered by
 * a Georgian panel placed over the region the Turkish lockup occupies.
 *
 * `panel.bg` is the artwork's own backdrop colour behind that lockup, sampled
 * from the published image, so the panel reads as part of the composition
 * rather than a sticker. `panel.side` and `panel.width` record where the
 * Turkish lockup sits on that particular slide — ten are right-hand, Fit & Flex
 * is left-hand, and Kalinsta carries two.
 *
 * Prices are the reference's own values converted to lari (see ASSETS.md).
 */

export type HeroPanel = {
  side: "left" | "right";
  /** share of the frame the Turkish lockup covers, as a percentage */
  width: number;
  /** sampled backdrop of the artwork behind the lockup */
  bg: string;
  /** copy flips to white over a dark backdrop */
  dark: boolean;
  /** "ŞEHİRDE / ENZA ETKİSİ" — the campaign wordmark */
  campaign?: boolean;
  /** the product line the offer applies to */
  line?: string;
  /** the headline value: a price, a percentage or a discount amount */
  value?: string;
  valueUnit?: string;
  /** small line under the value */
  suffix?: string;
  /** instalment chip */
  note?: string;
  cta: string;
};

/**
 * Mobile uses the reference's own 662x662 square artwork — a separate file per
 * slide, served by the reference from `<source media="(max-width: 576px)">` —
 * in the same square frame it renders in there. The Turkish lockup is baked
 * into those squares too, in a different place on each: ten of the twelve carry
 * it as a band across the top, `main` adds an offer card in the middle, and
 * `kalinsta` and `fitflex` place it diagonally. Each region below is the area
 * one lockup occupies, measured off the published square, with the backdrop
 * colour sampled from that same area.
 *
 * `panel` says which entry of `panels` supplies the Georgian copy for a region,
 * and `part` whether that region carries the campaign wordmark, the offer, or
 * the whole lockup.
 */
export type HeroMobileRegion = {
  /** x0, y0, x1, y1 as fractions of the square frame */
  box: [number, number, number, number];
  /** sampled backdrop of the artwork inside that region */
  bg: string;
  dark: boolean;
  panel: number;
  part: "all" | "campaign" | "offer";
};

/**
 * The reference's square mobile artwork carries a solid "İNCELE" pill near the
 * foot of ten of the twelve slides. Because it is a filled shape rather than
 * type sitting on photography, an identically placed Georgian pill replaces it
 * outright — no retouching, and the photograph underneath is untouched. The box
 * is the pill's own position on the published square, read off the artwork.
 */
export type HeroMobileCta = {
  box: [number, number, number, number];
  fill: string;
  dark: boolean;
};

export type HeroSlide = {
  id: string;
  name: string;
  href: string;
  desktop: string;
  mobile: string;
  panels: HeroPanel[];
  mobileRegions: HeroMobileRegion[];
  /** absent on the two slides where the reference has no bottom pill */
  mobileCta?: HeroMobileCta;
};

const CDN = "https://akn-enza.a-cdn.akinoncloud.com/";

export const HERO_INTERVAL = 10000;

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: "main",
    name: "ქალაქში — ენზას ეფექტი",
    href: "/campaigns/enza-effect",
    desktop: CDN + "cms/2026/09/03/90fced82-979c-424b-a4fe-b779f65bafe5.jpg",
    mobile: CDN + "cms/2026/09/03/13062309-34b3-4c3f-b417-b19c0c22bc8d.jpg",
    panels: [
      {
        // this slide's Turkish lockup runs from x=0.60 (airship hull wording plus
        // the offer card) rather than the usual 0.73, so the panel is wider here;
        // at 48 the solid edge lands exactly on 0.60 and the woman, the Galata
        // tower and the airship nose all stay in frame
        side: "right", width: 48, bg: "#e4e0dc", dark: false, campaign: true,
        line: "ENZA EFFECT",
        suffix: "სპეციალური შეთავაზება — დეტალები სალონსა და კონსულტანტთან",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.3], bg: "#6080a0", dark: true, panel: 0, part: "campaign" },
      { box: [0.34, 0.24, 0.9, 0.78], bg: "#8080a0", dark: true, panel: 0, part: "offer" },
    ],
  },
  {
    id: "student",
    name: "ახალგაზრდული ოთახი",
    href: "/products/youth",
    desktop: CDN + "cms/2026/09/03/8b79d6a5-f115-4e62-9fdb-c4c536a07f4b.jpg",
    mobile: CDN + "cms/2026/09/03/d65ea9c6-a023-4418-a942-0bc7a5c253d1.jpg",
    panels: [
      {
        side: "right", width: 30, bg: "#364469", dark: true, campaign: true,
        line: "ახალგაზრდული ოთახები",
        suffix: "იხილეთ კოლექცია და მიმდინარე შეთავაზებები",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.35], bg: "#2070c0", dark: true, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.409, 0.897, 0.591, 0.945], fill: "#ff3003", dark: true },
  },
  {
    id: "fitflex-modules",
    name: "FIT & FLEX — დამატებითი ფასდაკლება",
    href: "/fit-and-flex",
    desktop: CDN + "cms/2026/09/03/f38cdbf1-5e20-449c-a9a1-fba8dc64ca76.gif",
    mobile: CDN + "cms/2026/09/03/91197bf1-e0aa-4ba7-9fda-01c72007c6ec.gif",
    panels: [
      {
        side: "right", width: 30, bg: "#70444a", dark: true,
        line: "სეზონური შეთავაზებები",
        suffix: "მიმდინარე ფასდაკლებები — იხილეთ კოლექციაში",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.43], bg: "#302020", dark: true, panel: 0, part: "all" },
    ],
  },
  {
    id: "wedding-set",
    name: "Marsana — საქორწინო ნაკრები",
    href: "/products/bedroom/bedroom-sets",
    desktop: CDN + "cms/2026/09/03/21ca0e8d-53d3-4086-82d8-9a2066fcd8ef.gif",
    mobile: CDN + "cms/2026/09/03/48da3977-b429-4c10-b2a5-9f05c98fd65f.gif",
    panels: [
      {
        side: "right", width: 30, bg: "#dad7d3", dark: false,
        line: "Marsana — საქორწინო ნაკრები",
        suffix: "იხილეთ კოლექცია და მიმდინარე შეთავაზებები",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.37], bg: "#e0e0e0", dark: false, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.77, 0.913, 0.965, 0.966], fill: "#cdb7a9", dark: false },
  },
  {
    id: "perge",
    name: "Perge — ბოჰემური სერია",
    href: "/products/soft/sofa-sets",
    desktop: CDN + "cms/2026/09/03/4ecc8ed9-cad0-4c86-842c-4a141e1e600f.gif",
    mobile: CDN + "cms/2026/09/03/828822b8-92f1-4e9d-93b8-c8aa20ac4233.gif",
    panels: [
      {
        side: "right", width: 30, bg: "#536e6f", dark: true, campaign: true,
        line: "ბოჰემური სერია Perge",
        suffix: "იხილეთ სერია და მიმდინარე შეთავაზებები",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.33], bg: "#608080", dark: true, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.782, 0.926, 0.965, 0.975], fill: "#ff3003", dark: true },
  },
  {
    id: "novas",
    name: "Segura — რბილი ავეჯის კომპლექტი",
    href: "/products/soft/sofa-beds",
    desktop: CDN + "cms/2026/09/03/a68d8612-8b3c-4468-897b-d110d29c3719.gif",
    mobile: CDN + "cms/2026/09/03/ad642a84-b3bf-4fc6-8b58-3fd33b30f2d0.gif",
    panels: [
      {
        side: "right", width: 30, bg: "#747063", dark: true, campaign: true,
        line: "Segura — რბილი ავეჯის კომპლექტი",
        suffix: "ხელმისაწვდომია განვადებით",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.42], bg: "#404030", dark: true, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.409, 0.917, 0.592, 0.966], fill: "#ff3003", dark: true },
  },
  {
    id: "autumn",
    name: "ყველაზე პოპულარული კომპლექტები",
    href: "/products/soft/sofa-sets",
    desktop: CDN + "cms/2026/09/03/418968a2-176f-4c00-8518-c8e23a85f341.gif",
    mobile: CDN + "cms/2026/09/03/5c6c8a71-71e6-45ce-a58a-41c1efe422b7.gif",
    panels: [
      {
        side: "right", width: 30, bg: "#4f4a35", dark: true, campaign: true,
        line: "ყველაზე პოპულარული რბილი ავეჯი",
        suffix: "ხელმისაწვდომია განვადებით",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.35], bg: "#202010", dark: true, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.774, 0.917, 0.958, 0.966], fill: "#ff3003", dark: true },
  },
  {
    id: "bedroom",
    name: "საძინებელი — ბაზა და საწოლი",
    href: "/products/bedroom/beds",
    desktop: CDN + "cms/2026/09/03/5f2dbe17-3b4f-42ca-888f-cd61dcc1eb63.jpg",
    mobile: CDN + "cms/2026/09/03/aba9d7b8-95e3-40e7-878b-3f5ec8734bcf.jpg",
    panels: [
      {
        side: "right", width: 30, bg: "#8d8177", dark: true, campaign: true,
        line: "თავსაყრდენიანი ბაზები და საწოლები",
        suffix: "იხილეთ კოლექცია და მიმდინარე შეთავაზებები",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.35], bg: "#908070", dark: true, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.796, 0.934, 0.977, 0.981], fill: "#f1aa42", dark: true },
  },
  {
    id: "corner",
    name: "კუთხის კომპლექტები",
    href: "/products/soft/corner-sofas",
    desktop: CDN + "cms/2026/09/03/3a65946b-38ef-4ae0-86f7-9da22336336b.jpg",
    mobile: CDN + "cms/2026/09/03/7868494f-50c1-4c8f-8abd-36aafe2c1870.jpg",
    panels: [
      {
        side: "right", width: 30, bg: "#7f8165", dark: true, campaign: true,
        line: "კუთხის კომპლექტები",
        suffix: "იხილეთ კოლექცია და მიმდინარე შეთავაზებები",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.35], bg: "#707060", dark: true, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.78, 0.928, 0.963, 0.976], fill: "#ff3003", dark: true },
  },
  {
    id: "balcony",
    name: "სამზარეულოს მაგიდები და სკამები",
    // `extra/kitchen-tables` until 2026-12-02: „დამატებითი ავეჯი" was
    // dissolved in the panel and this subcategory now lives under „მაგიდა"
    href: "/products/tables/kitchen-tables",
    desktop: CDN + "cms/2026/09/03/80b3e487-44da-4fc3-a4a3-fa4f3978f1c7.jpg",
    mobile: CDN + "cms/2026/09/03/6dc72ada-ac8b-4e1a-9c46-27749161fa5b.jpg",
    panels: [
      {
        side: "right", width: 30, bg: "#594234", dark: true, campaign: true,
        line: "სამზარეულოს მაგიდისა და სკამების ნაკრები",
        suffix: "იხილეთ კოლექცია და მიმდინარე შეთავაზებები",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0, 0, 1, 0.35], bg: "#504030", dark: true, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.755, 0.919, 0.936, 0.966], fill: "#ff3003", dark: true },
  },
  {
    id: "kalinsta",
    name: "Kalinsta — ონლაინ სპეციალური",
    href: "/products/bedroom/wardrobes",
    desktop: CDN + "cms/2026/09/03/3577c82d-e143-4825-a0a9-6c2d267ab044.jpg",
    mobile: CDN + "cms/2026/09/03/4c2c53c3-acbc-45c0-9d00-d43f959bb1e8.jpg",
    // this slide carries two lockups on the reference — both are localized
    panels: [
      {
        side: "left", width: 27, bg: "#c7b7ae", dark: false,
        line: "ონლაინ სპეციალური — Kalinsta კარადები",
        suffix: "იხილეთ კოლექცია და მიმდინარე შეთავაზებები",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
      {
        side: "right", width: 27, bg: "#c2b8b2", dark: false,
        line: "ონლაინ სპეციალური — საწერი მაგიდები",
        suffix: "იხილეთ კოლექცია და მიმდინარე შეთავაზებები",
        note: "9 თვემდე განვადება",
        cta: "იხილეთ",
      },
    ],
    mobileRegions: [
      { box: [0.42, 0.06, 1, 0.33], bg: "#c0b0a0", dark: false, panel: 1, part: "all" },
      { box: [0.05, 0.6, 0.62, 0.88], bg: "#c0b0b0", dark: false, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.796, 0.919, 0.977, 0.966], fill: "#ff3003", dark: true },
  },
  {
    id: "fitflex",
    name: "FIT & FLEX",
    href: "/fit-and-flex",
    desktop: CDN + "cms/2026/06/09/733a7666-7dbc-4ac7-83c5-acd48f5b19fa.jpg",
    mobile: CDN + "cms/2026/06/09/6bd123c3-882c-4a29-9f56-745cb4389660.jpg",
    // the only slide whose lockup sits on the left
    panels: [
      {
        side: "left", width: 33, bg: "#442349", dark: true,
        line: "რამდენ კვადრატულ მეტრში ეტევა თქვენი ოცნებები?",
        value: "FIT & FLEX",
        suffix: "უსაზღვრო გადაწყვეტები",
        cta: "აღმოაჩინე",
      },
    ],
    mobileRegions: [
      { box: [0, 0.03, 0.5, 0.58], bg: "#402040", dark: true, panel: 0, part: "all" },
    ],
    mobileCta: { box: [0.752, 0.902, 0.952, 0.96], fill: "#402040", dark: true },
  },
];

/** Footnote row under the slider, as on the reference. */
export const HERO_FOOTNOTE = {
  text: "ენზა ჰოუმი — Yataş Group-ის ავეჯის, მატრასისა და სახლის ტექსტილის კონცეპტ-ბრენდი.",
  cta: "მეტის აღმოსაჩენად",
};

