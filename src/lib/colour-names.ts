import { translateCatalogueText } from "@/lib/catalogue-terms";

/**
 * Georgian colour names → a swatch, and a family to filter by.
 *
 * MEASURED on the live catalogue: of 3,204 visible products **600** have a
 * curated colour row (`product_colors`) and are therefore filterable by
 * colour, while **1,814 more carry a colour NAME** in `products.colour_ka`
 * that the site never showed and the filter never counted — three quarters of
 * the shop knows its own colour and only a fifth could be searched by it.
 *
 * Two jobs, deliberately separate:
 *
 *   · `colourHex` — what to DRAW. A name the list does not know gets no
 *     swatch at all, because an invented colour next to a sofa is worse than
 *     no colour: the customer would buy the square, not the photograph;
 *   · `colourFamily` — what to FILTER by. „მუქი ლურჯი", „საქსონური ლურჯი"
 *     and „ინდიგო" are three names and one question. Without this the filter
 *     would offer sixty chips and each would find four products.
 *
 * The names are the catalogue's own, in its own spelling; the hexes are
 * ordinary readings of those words, chosen to sit honestly beside a photo.
 */

/** family → the colour drawn for it */
export const COLOUR_FAMILIES: Record<string, string> = {
  თეთრი: "#f6f4f1",
  შავი: "#1a1a1a",
  ნაცრისფერი: "#9a9a9a",
  ბეჟი: "#d9c7a8",
  ყავისფერი: "#6b4b36",
  ლურჯი: "#2f5fa8",
  მწვანე: "#4a7c3f",
  წითელი: "#c62828",
  ვარდისფერი: "#e3a6b5",
  იისფერი: "#7a4fa0",
  ყვითელი: "#e8b923",
  ნარინჯისფერი: "#e0762c",
};

/**
 * Every name the catalogue uses, to its family.
 *
 * Written out rather than guessed at from the word's ending: „ვიზონი" is a
 * mink brown and „ეკრიუ" an off-white, and no rule about Georgian suffixes
 * would get either of them right.
 */
const NAME_TO_FAMILY: Record<string, string> = {
  // white / off-white
  თეთრი: "თეთრი", მოთეთრო: "თეთრი", ეკრიუ: "თეთრი", ძვლისფერი: "თეთრი",
  "ოპტიკური თეთრი": "თეთრი", სელისფერი: "თეთრი", "კაშკაშა კრემისფერი": "თეთრი",
  კრემისფერი: "ბეჟი", შამპანურისფერი: "ბეჟი",

  // black / grey
  შავი: "შავი", აბანოზი: "შავი", ანტრაციტი: "ნაცრისფერი", ფუმე: "ნაცრისფერი",
  ნაცრისფერი: "ნაცრისფერი", "ღია ნაცრისფერი": "ნაცრისფერი",
  "მუქი ნაცრისფერი": "ნაცრისფერი", "საშუალო ნაცრისფერი": "ნაცრისფერი",
  "ნაცრისფერ-იისფერი": "ნაცრისფერი", ვერცხლისფერი: "ნაცრისფერი",
  მეტალიკი: "ნაცრისფერი", ტრავერტინი: "ბეჟი", ქვისფერი: "ბეჟი",
  მარმარილო: "ნაცრისფერი",

  // beige / sand / wood
  ბეჟი: "ბეჟი", ქვიშისფერი: "ბეჟი", "ქვიშისფერი ბეჟი": "ბეჟი",
  ვიზონი: "ბეჟი", აქლემისფერი: "ბეჟი", "ნატურალური მუხა": "ბეჟი",
  მუხისფერი: "ყავისფერი", "ღია მუხისფერი": "ბეჟი", "მუქი მუხისფერი": "ყავისფერი",
  "ნაცრისფერ მუხისფერი": "ნაცრისფერი", კაკლისფერი: "ყავისფერი",
  "მუქი კაკლისფერი": "ყავისფერი", ყავისფერი: "ყავისფერი",
  "მუქი ყავისფერი": "ყავისფერი", "ღია ყავისფერი": "ბეჟი",
  "რძიანი ყავისფერი": "ბეჟი", დარიჩინისფერი: "ყავისფერი",
  ბრინჯაოსფერი: "ყავისფერი", თაბაკისფერი: "ყავისფერი",
  "ნატურალური ხის ფერი": "ბეჟი", "წითელ-ყავისფერი": "ყავისფერი",
  "ფერადოვანი ქარვისფერი": "ყავისფერი", პერუ: "ყავისფერი",

  // blue
  ლურჯი: "ლურჯი", "მუქი ლურჯი": "ლურჯი", "ღია ლურჯი": "ლურჯი",
  "ღია მუქი ლურჯი": "ლურჯი", ინდიგო: "ლურჯი", "მუქი ინდიგო": "ლურჯი",
  "საქსონური ლურჯი": "ლურჯი", "ყინულისფერი ლურჯი": "ლურჯი",
  ფირუზისფერი: "ლურჯი", "მუქი ცისფერ-მწვანე": "ლურჯი", ცისფერი: "ლურჯი",
  ნავთისფერი: "ლურჯი",

  // green
  მწვანე: "მწვანე", "სალბის მწვანე": "მწვანე", "ნილოსის მწვანე": "მწვანე",
  "ღია მწვანე": "მწვანე", ზეთისხილისფერი: "მწვანე",
  "ზეთისხილისფერი მწვანე": "მწვანე", ხაკი: "მწვანე", "მუქი ხაკი": "მწვანე",
  მენთოლისფერი: "მწვანე", ზურმუხტისფერი: "მწვანე", "ნავთისფერი მწვანე": "მწვანე",
  "ნუშისფერი მწვანე": "მწვანე", "წყლისფერი მწვანე": "მწვანე",
  "ჩაისფერი მწვანე": "მწვანე", კივი: "მწვანე",

  // red / pink / purple
  წითელი: "წითელი", ბორდო: "წითელი", ალუბლისფერი: "წითელი",
  აგურისფერი: "წითელი", "ღია აგურისფერი": "წითელი", ტერაკოტა: "წითელი",
  მარჯნისფერი: "წითელი", ვარდისფერი: "ვარდისფერი",
  "ღია ვარდისფერი": "ვარდისფერი", "მუქი ვარდისფერი": "ვარდისფერი",
  "ხმელი ვარდის ფერი": "ვარდისფერი", "შაქრის ვარდისფერი": "ვარდისფერი",
  "მზის ჩასვლის ვარდისფერი": "ვარდისფერი", პუდრისფერი: "ვარდისფერი",
  ორაგულისფერი: "ვარდისფერი", "მუქი ორაგულისფერი": "ვარდისფერი",
  ფუქსია: "ვარდისფერი", "ბროწეულის ყვავილი": "ვარდისფერი",
  იისფერი: "იისფერი", იასამნისფერი: "იისფერი", ქლიავისფერი: "იისფერი",

  // yellow / orange
  ყვითელი: "ყვითელი", მდოგვისფერი: "ყვითელი", "ყვითელი მდოგვისფერი": "ყვითელი",
  ზაფრანისფერი: "ყვითელი", ნარინჯისფერი: "ნარინჯისფერი",
};

/**
 * Names that mean "no single colour". They are left without a swatch on
 * purpose: one square cannot stand for „მრავალფერი", and a glass table is
 * not grey.
 */
const NOT_A_COLOUR = new Set([
  "მრავალფერი", "გამჭვირვალე", "გამჭვირვალე მინა", "უფერო", "ქამელეონი",
  "სტანდარტული",
]);

function normalise(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * The part of a compound name that decides the colour.
 *
 * „მუხისფერი / კრემისფერი" is a two-tone piece and the FIRST name is the one
 * the eye reads first — the body of the furniture, not its trim.
 */
function leading(name: string): string {
  return normalise(name).split("/")[0].trim();
}

/** The family a colour belongs to, for the filter. Null when it has none. */
/**
 * The same map, in English (owner's request, 2026-11-20: everything switches).
 *
 * 🔴 WHY THIS IS GENERATED AND NOT TYPED OUT. The colour a shopper sees on
 * `/en` is „anthracite", and the filter chips beside it are built from the
 * same words — so a filter that only knows „ანტრაციტი" would answer an
 * English chip with nothing at all. That was the reason colours were the one
 * thing left in Georgian: translating the NAME without teaching the FILTER
 * would have emptied it silently.
 *
 * Both sides now come from one source. Every Georgian name in the map above
 * is put through the catalogue's own term list — the same list that
 * translates the product names — and its English form points at the same
 * family. Add a colour to `NAME_TO_FAMILY` and its English alias appears with
 * it; there is no second list to keep in step.
 */
const ENGLISH_TO_FAMILY: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const [georgian, family] of Object.entries(NAME_TO_FAMILY)) {
    const english = translateCatalogueText(georgian);
    if (english) out[normalise(english)] = family;
  }
  return out;
})();

export function colourFamily(name: string): string | null {
  const whole = normalise(name);
  if (!whole || NOT_A_COLOUR.has(whole)) return null;
  const head = leading(whole);
  if (NOT_A_COLOUR.has(head)) return null;
  return NAME_TO_FAMILY[whole] ?? NAME_TO_FAMILY[head]
    ?? ENGLISH_TO_FAMILY[whole] ?? ENGLISH_TO_FAMILY[head] ?? null;
}

/** The colour to draw for a name, or null when nothing honest can be drawn. */
export function colourHex(name: string): string | null {
  const family = colourFamily(name);
  return family ? COLOUR_FAMILIES[family] ?? null : null;
}

/**
 * The swatch a product gets from its colour NAME, when nobody has curated one.
 *
 * Keeps the catalogue's OWN word — „ინდიგო", not „ლურჯი" — because on a
 * product page the specific name is the true one and the customer came for
 * that sofa, not for the family. The filter is where the family matters, and
 * `colorsIn` groups these same names into families for exactly that.
 */
export function colourFromName(
  name: string | null | undefined,
): { name: string; hex: string }[] {
  const written = (name ?? "").trim().replace(/\s+/g, " ");
  const family = colourFamily(written);
  const hex = family ? COLOUR_FAMILIES[family] : null;
  return family && hex ? [{ name: written, hex }] : [];
}
