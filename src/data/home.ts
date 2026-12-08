/**
 * Homepage content — the same section order, the same slot shapes and the same
 * imagery as the reference homepage (https://www.enzahome.com.tr/).
 */

/**
 * 🔴 THE HERO SLIDES ARE NOT HERE. `HeroSlide`, `HERO_SLIDES` and
 * `HERO_FOOTNOTE` lived in this file AND in `src/data/hero.ts`, and only the
 * second copy was ever rendered: `HeroSlider` and `lib/media.ts` both import
 * from `@/data/hero`, and nothing imported these.
 *
 * The dead copy was not harmless. It had drifted — it still pointed a slide
 * at `/products/dining/dining-sets`, a 404 since the owner moved that
 * subcategory under „მაგიდა" — so reading this file told you the home page
 * linked somewhere it does not, and editing it changed nothing on the site.
 * Deleted 2026-12-02 on the owner's instruction.
 *
 * The slides, their footnote and the mobile hotspot boxes: `src/data/hero.ts`.
 */

/** Split image/text banner — the `homepage-banner__container` on the reference. */
export type SplitBanner = {
  id: string;
  image: string;
  imageAlt: string;
  /** artwork frame; the reference sizes every banner image 624x500 except the
      emoticon one, whose <img> keeps its natural 1600x1084 ratio (423 tall) */
  imageAspect?: string;
  reverse?: boolean;
  background?: string;
  title: string;
  subtitle?: string;
  body?: string[];
  cta?: { label: string; href: string };
  /** interactive hotspot with a product card, as on the reference's first banner */
  pin?: {
    top: string;
    left: string;
    label: string;
    /** no price here: every customer-facing figure comes from the pricing source */
    product: { name: string; desc: string; href: string; id: string };
  };
};

export const SPLIT_BANNERS: Record<string, SplitBanner> = {
  // Reference banner 1 — `Enza'nın Yaşam Alanlarını Keşfedin`, #f7f7f7, reversed,
  // with the interactive product hotspot.
  emoticon: {
    id: "emoticon",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/07/09/3baf0ab8-5664-418f-a769-83003c8ddc38.jpg",
    imageAlt: "Emoticon ტყავის დივანი",
    imageAspect: "1600/1084",
    reverse: true,
    background: "#f7f7f7",
    title: "ენზას საცხოვრებელი სივრცეების აღმოჩენა",
    body: [
      "ენზა ჰოუმი იწვევს მათ, ვინც სივრცეში უნაკლო ელეგანტურობას ეძებს — თანამედროვე ხედვით შექმნილი ნივთების აღმოსაჩენად.",
      "ფოტოზე მონიშნულ ნივთზე დაჭერით განაგრძეთ დათვალიერება.",
    ],
    cta: { label: "იხილეთ", href: "/products/soft/sofa-sets" },
    pin: {
      top: "48%",
      left: "78%",
      label: "Emoticon დივანი",
      product: {
        id: "emoticon",
        name: "EMOTICON",
        desc: "100% ნატურალური ტყავი, ბუმბულის შიგთავსი, ლუქსი და ესთეტიკური დიზაინი",
        href: "/products/soft/sofa-sets",
      },
    },
  },

  // Reference banner 2 — `Enza'nın Ulaşılabilir Tasarım Felsefesi / Az çoktur!`
  philosophy: {
    id: "philosophy",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/11/02/96bfed15-f552-4b10-a72b-65acffb009a4.jpg",
    imageAlt: "ენზას დიზაინერული პარტნიორები",
    reverse: false,
    title: "ენზას ხელმისაწვდომი დიზაინის ფილოსოფია",
    subtitle: "ნაკლები — მეტია!",
    body: [
      "ენზა ჰოუმი საკუთარი დიზაინერული გუნდის გარდა მსოფლიოს წამყვან დიზაინ-ბიუროებთანაც თანამშრომლობს და ორიგინალურ, თანამედროვე და ფუნქციურ ავეჯს ქმნის.",
      "ესთეტიკური ავეჯის გვერდით ენზა ჰოუმი განსხვავებულ დეკორაციულ იდეებსაც გთავაზობთ და ყოველდღიურობას დახვეწილობას მატებს.",
    ],
    cta: { label: "იხილეთ", href: "/about" },
  },

  // Reference banner 3 — Comfort Plus, on the reference's own #a69d98 ground.
  comfort: {
    id: "comfort",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/06/13/e534ab59-cb9b-4059-a734-8387c2deda53.jpg",
    imageAlt: "Enza Comfort Plus",
    reverse: false,
    background: "#a69d98",
    title: "კომფორტის ბევრად განსხვავებული, ბევრად მეტი განცდა…",
    body: [
      "ენზას მუდმივი სწრაფვის შედეგი — ყოველთვის უკეთესი. გაიცანით Enza Comfort Plus სერიის დივნები, რომლებმაც კომფორტი ხელახლა განსაზღვრეს.",
    ],
    cta: { label: "აღმოაჩინეთ", href: "/products/soft" },
  },

  // Reference banner 4 — `İSTER EVİNİZDE İSTER MAĞAZADA…`, white, reversed.
  architects: {
    id: "architects",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/07/14/0299d533-3fe9-49ce-ac44-46d7687cd587.jpg",
    imageAlt: "ენზას არქიტექტორებთან დაგეგმვა",
    reverse: true,
    background: "#ffffff",
    title: "სახლში თუ მაღაზიაში — დაგეგმე ენზას არქიტექტორებთან",
    body: [
      "დარგის სპეციალისტ ინტერიერის დიზაინერებთან ერთად, თქვენს ბიუჯეტსა და სტილზე მორგებული დეკორაციული გადაწყვეტები თქვენი სივრცის ზომებით 3D ვიზუალიზაციად იქცევა — და ისე ხორციელდება, როგორც წარმოგედგინათ.",
    ],
    cta: { label: "იხილეთ", href: "/interior-design" },
  },

  // Reference banner 5 — `Yataş Uykusu Enza Home'da!`
  sleep: {
    id: "sleep",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2025/03/10/4808171f-b726-48b8-b8ed-a0590dc4eba8.jpg",
    imageAlt: "Yataş-ის ძილი ენზა ჰოუმში",
    reverse: false,
    title: "Yataş-ის ძილი ენზა ჰოუმში!",
    subtitle: "ისარგებლეთ ტესტირების უპირატესობით",
    body: [
      "პროფესიული Yataş-ის ძილი წლების განმავლობაში შენარჩუნებული ხარისხით, საძინებელს ელეგანტურობის შემმატებელი ტექსტილი და საწოლის ალტერნატიული ბაზები — ენზა ჰოუმში.",
    ],
    cta: { label: "იხილეთ", href: "/products/mattress" },
  },

  // Reference banner 6 — `YENİ ÜYELERE ÖZEL İNDİRİM`, #f7f7f7.
  newMember: {
    id: "new-member",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2023/11/02/43fbe6ab-e0ba-4bc0-8733-058f0706f8f7.jpg",
    imageAlt: "ახალ მომხმარებელს სპეციალური ფასდაკლება",
    reverse: false,
    background: "#f7f7f7",
    title: "ახალ მომხმარებელს სპეციალური ფასდაკლება",
    body: [
      "ახალ მომხმარებელს 100 ₾ ფასდაკლება ვრცელდება ავეჯის ყველა შენაძენზე, E-Effect ხალიჩების კოლექციისა და 80x50, 80x150 ზომის ხალიჩების გარდა.",
      "კამპანია ერთჯერადია და მოქმედებს პირველივე შენაძენზე.",
    ],
    cta: { label: "იხილეთ", href: "/campaigns/new-member" },
  },

  // Reference banner 7 — `Uluslararası 10 Tasarım Ödülü`, #f7f7f7, reversed.
  awards: {
    id: "awards",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2026/03/09/a7f33faf-470b-49a8-9997-f3f261cedef9.jpg",
    imageAlt: "ენზა ჰოუმის საერთაშორისო დიზაინის ჯილდოები",
    reverse: true,
    background: "#f7f7f7",
    title: "ენზა ჰოუმი 10 საერთაშორისო დიზაინის ჯილდოს მფლობელია",
    body: [
      "ენზა ჰოუმმა საერთაშორისო დიზაინის სამყაროს კიდევ ერთი პრესტიჟული ჯილდო მოიპოვა და მე-10 საერთაშორისო დიზაინის ჯილდოს მფლობელი გახდა.",
      "ნოვატორული დიზაინის ხედვა, ესთეტიკური დეტალები და ფუნქციურობა — ეს მიდგომა გლობალურ მასშტაბზე აღიარებას აგრძელებს.",
    ],
    cta: { label: "იხილეთ", href: "/about/awards" },
  },
};

/**
 * `home-dual-slider` on the reference: a 600px band over a background image
 * holding a 405px white panel (artwork above a centred display-serif title)
 * and, beside it, a carousel of five 205px columns each stacking two 176×208
 * category tiles — ten tiles in all, each a 152×96 picture over a centred label.
 */
export const DUAL_SLIDER = {
  backgroundImage:
    "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/12/f2d79635-61f0-4464-adf7-9d728f89726b.jpg",
  left: {
    title: "სეზონის საუკეთესოები",
    text: "შემოდგომა 2026",
    href: "/products/soft/sofa-sets",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2025/12/29/5d20c141-3f62-41da-a9cb-3bc8ad9042bd.jpg",
    mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2025/12/29/dd6430f6-905b-46ab-8718-64ad3dc98466.jpg",
  },
  /**
   * Ten tiles, in the reference's order.
   *
   * Three of them — „სასადილო", „ჟურნალის მაგიდები", „TV მაგიდები" — were
   * pointing at `dining/dining-sets`, `extra/coffee-tables` and
   * `dining/tv-stands`, all 404 since the owner moved those subcategories
   * under „მაგიდა" (`tables`) in the panel. Re-pointed there on the owner's
   * instruction, 2026-12-02. `DualSlider` checks every one of these against
   * the live tree anyway, so a tile can never again invite a visitor into a
   * page that does not exist — it simply disappears until someone fixes it.
   */
  tiles: [
    { label: "განათება", href: "/products/lighting",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/ee9bee77-4684-43aa-baa5-505ef6e97ab0.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/02bc71f2-e16a-469d-acd9-2cc5167094f4.jpg" },
    { label: "სასადილო", href: "/products/tables/dining-sets",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/aeb168f0-dcae-41c5-8503-86fadf386568.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/65680784-ac68-4dac-855a-43c58d9f7fa7.jpg" },
    { label: "რბილი ავეჯი", href: "/products/soft",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/0d01091f-ca54-48d5-849a-688cc0e44226.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/17a3463a-4ba2-4fc5-bc9f-27c23342c5f1.jpg" },
    { label: "ახალგაზრდული", href: "/products/youth",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/3141bbf2-c4a2-4b85-8a44-6f6137efaa27.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/3cd9ddca-be51-456c-9468-cf84e86901b0.jpg" },
    { label: "მატრასი", href: "/products/mattress",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/688f97c5-3002-4c2e-b4cd-476017030939.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/1761652f-e490-4540-b18b-f217a59f3626.jpg" },
    { label: "ჟურნალის მაგიდები", href: "/products/tables/coffee-tables",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/1661e7bd-e94f-45b8-9707-1a5ef7ddc067.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/526b373d-4055-4860-85d1-3094089cfee7.jpg" },
    { label: "TV მაგიდები", href: "/products/tables/tv-stands",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/402767d7-36ec-448c-8730-6532bc2404c4.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/16ea848a-5b4d-4814-9662-e87160765d0b.jpg" },
    { label: "თეთრეულის კომპლექტი", href: "/products/textile/bedding",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/a6f27de8-5d0f-4406-ace5-a6a9acb7e4fa.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/27/bc656519-c4e0-474b-bb19-66ea3d8e11eb.jpg" },
    { label: "საძინებელი", href: "/products/bedroom",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2022/05/06/76931ea0-5826-49cf-8eef-8c77feb3b43b.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2022/05/06/d44702b7-8f62-48af-ad2b-bfe791176ceb.jpg" },
    { label: "ხალიჩა", href: "/products/rugs",
      image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2022/05/06/4a736d8b-b101-45a9-9264-b1dd4fe1f5fa.jpg",
      mobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2022/05/06/7b64e6c0-a9d4-4ccd-929d-ced8ad5248d0.jpg" },
  ],
};

export const TRUST_ITEMS = [
  {
    title: "2 წლიანი გარანტია",
    text: "ჩვენი პროდუქციის საშუალო გარანტია 2 წელია. საიტზე გამოტანილი ყველა ნივთი Yataş-ის გარანტიით სარგებლობს.",
    icon: "shield",
  },
  {
    title: "უფასო მიწოდება",
    text: "უფასო მიწოდება და აწყობა თბილისის მასშტაბით, 2000 ₾-ზე მეტ შენაძენზე — მთელ საქართველოში.",
    icon: "truck",
  },
  {
    title: "უსაფრთხო შენაძენი",
    /**
     * 🔴 It said „გადახდა დაცული SSL არხით" — a promise about a card payment
     * that this checkout never takes. What IS true is the order itself: the
     * form is served over HTTPS and the data goes nowhere else. So the claim
     * now names the thing that actually happens.
     */
    text: "შეკვეთის მონაცემები დაშიფრულ არხით იგზავნება და მესამე მხარეს არ გადაეცემა.",
    icon: "lock",
  },
];

export const DECORATION = {
  title: "დეკორაციის იდეები",
  href: "/blog",
  left: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/28/95f8a326-f1cc-4a1f-a07c-f9a14a45506e.png",
  leftMobile: "https://akn-enza.a-cdn.akinoncloud.com/cms/2024/05/28/46df888c-5185-47f7-af26-9b6eb1da35d9.jpg",
  right: "https://akn-enza.a-cdn.akinoncloud.com/products/2026/03/12/52040/d15212cc-f1c5-4ac8-a0ef-ead5deae755d_size1684x950.jpg",
  rightMobile: "https://akn-enza.a-cdn.akinoncloud.com/products/2026/03/12/52040/d15212cc-f1c5-4ac8-a0ef-ead5deae755d_size1684x950.jpg",
  caption: "მინიმალისტური დიზაინის სუფთა ესთეტიკა",
  cta: "დაიწყე შოპინგი",
};

/**
 * `home-in-world` — the reference's store-network block.
 *
 * The map is the reference's own `enza-dunya.svg`. On the live reference it
 * renders 0px tall: the SVG carries only `viewBox="0 0 600 193.5"` and no
 * width/height, so it has no intrinsic size, and the block's base rule
 * `width: 100%` overrides the desktop rule `width: 37.0875rem`, leaving the
 * browser nothing to compute a height from. The intended size is written in the
 * reference's own stylesheet — 593.4 x 191.2, centred on the panel at bottom 0 —
 * and is applied explicitly here so the artwork actually appears.
 *
 * Country coordinates, type sizes and store photographs below are the
 * reference's, read out of its stylesheet rule by rule; only the names are
 * localised.
 */
export type WorldCountry = {
  name: string;
  image: string;
  /** real coordinates; the marker's position is derived, never hand-placed */
  lat: number;
  lon: number;
};

export const IN_WORLD_MAP = {
  /**
   * The field the markers are plotted on, in degrees.
   *
   * Equirectangular and deliberately CROPPED to the countries Enza is in,
   * rather than the whole globe: fourteen of the eighteen sit between Britain
   * and Kazakhstan, and on a full world map they collapse into one smudge over
   * Europe while two thirds of the picture stays empty.
   */
  west: -112,
  east: 82,
  north: 60,
  south: -38,
  /** the plotted field's aspect, used for the SVG viewBox */
  get width() { return this.east - this.west; },
  get height() { return this.north - this.south; },
};

/**
 * Where a country sits on that field, as a percentage of the panel.
 *
 * Kept as a function rather than baked into the data so the two surfaces that
 * need it — the marker and its halo — cannot drift apart, and so a change to
 * the crop above moves everything at once.
 */
export function worldPoint(c: { lat: number; lon: number }) {
  const m = IN_WORLD_MAP;
  return {
    x: ((c.lon - m.west) / m.width) * 100,
    y: ((m.north - c.lat) / m.height) * 100,
  };
}

export const IN_WORLD = {
  title: "ენზა მსოფლიოში",
  subtitle:
    "საქართველოსა და მის ფარგლებს გარეთ 300-ზე მეტი ენზა ჰოუმის სალონით ჩვენს ფილოსოფიას მსოფლიოს ვაცნობთ.",
  cta: { label: "დათვალიერება", href: "/stores" },
  /** the reference opens on its 13th country; that entry's photo is the default */
  defaultIndex: 12,
  countries: [
  {
    name: "საქართველო",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/7aff84d0-15f3-4cc3-a337-8aca0d830e2c.jpg",
    lat: 42.0, lon: 43.5,
  },
  {
    name: "სამხრეთ აფრიკა",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/7fe40375-4710-4e20-8f48-c3b9c9ed6e63.jpg",
    lat: -29.0, lon: 24.7,
  },
  {
    name: "ნიდერლანდები",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/2b44b992-05f7-4f4c-ba40-a495fc9a083d.jpg",
    lat: 52.2, lon: 5.3,
  },
  {
    name: "ერაყი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/413b94d0-2f62-442a-a642-54ada48a98df.jpg",
    lat: 33.2, lon: 43.7,
  },
  {
    name: "აშშ",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/19be7df3-3141-4065-835e-9123a960ea89.jpg",
    lat: 39.5, lon: -98.5,
  },
  {
    name: "ავსტრია",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/43720d22-5b4c-45f8-b9df-fa785f061ec3.jpg",
    lat: 47.6, lon: 14.1,
  },
  {
    name: "გერმანია",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/08167677-16a0-4665-8f07-c4ec1516c155.jpg",
    lat: 51.2, lon: 10.4,
  },
  {
    name: "ალბანეთი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/abb1bdc1-11f1-422f-9675-22e12fc561f6.jpg",
    lat: 41.2, lon: 20.2,
  },
  {
    name: "აზერბაიჯანი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/bd79ba26-77b1-4d3f-b079-32f91f964a00.jpg",
    lat: 40.4, lon: 47.6,
  },
  {
    name: "ომანი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/975e36ec-4ba1-405c-831d-ef42cd0ebaf0.jpg",
    lat: 21.5, lon: 56.0,
  },
  {
    name: "ირანი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2022/02/14/58554949-c845-4a41-b41a-087aca987396.jpg",
    lat: 32.4, lon: 53.7,
  },
  {
    name: "რუსეთი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/84a71a81-4219-47c0-8785-69f182038ac2.jpg",
    lat: 55.8, lon: 37.6,
  },
  {
    name: "თურქეთი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/26c5b778-3ab0-40c3-b162-0b7cf246c907.jpg",
    lat: 39.0, lon: 35.2,
  },
  {
    name: "დიდი ბრიტანეთი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/08/12/57a7529f-832e-4ca1-9f04-207138fdf7e0.png",
    lat: 53.5, lon: -2.5,
  },
  {
    name: "ყაზახეთი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/422a9fb8-f949-443a-9cef-feb452792ea1.jpg",
    lat: 48.0, lon: 67.0,
  },
  {
    name: "მაკედონია",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2021/11/10/c2d6ecbc-8ffc-4aad-af52-dc73068a8127.jpg",
    lat: 41.6, lon: 21.7,
  },
  {
    name: "საუდის არაბეთი",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2022/02/14/495f7945-ab96-42ef-8c09-0bd0d6ed7226.jpg",
    lat: 24.0, lon: 45.0,
  },
  {
    name: "ბოსნია და ჰერცეგოვინა",
    image: "https://akn-enza.a-cdn.akinoncloud.com/cms/2022/02/14/9886df54-3d92-4c67-84ba-3590f70223ff.jpg",
    lat: 44.0, lon: 18.0,
  },
  ] as WorldCountry[],
};
