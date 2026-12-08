/**
 * The words shoppers type that this catalogue does not contain.
 *
 * MEASURED against the live catalogue, not guessed: „ტახტი" — an everyday
 * Georgian word for a couch — returns **nothing**, while „დივან" matches 74
 * products. „ლამპა" returns nothing; „სანათ" matches 23. Somebody searching
 * in English finds nothing at all, because every product name is Georgian.
 *
 * Each target below was counted in the live catalogue before it was written
 * here; an alias that points at a word nothing is called would only replace
 * one empty result with another.
 *
 * This is NOT spell-checking (`translit.ts` already answers „divani"), and it
 * is not a thesaurus. It is a short list of words that mean the same thing to
 * a customer and a different thing to the database.
 */

/** query word → the word the catalogue actually uses (a stem, so it matches endings) */
const ALIASES: Record<string, string> = {
  // Georgian words the catalogue does not use
  ტახტი: "დივან",
  ტახტები: "დივან",
  ლოგინი: "საწოლ",
  ფოტელი: "სავარძელ",
  ლამპა: "სანათ",
  განათება: "სანათ",
  // the same piece of furniture, spelled with ტ in the menu and თ in the
  // product names — a customer cannot be expected to know which
  ტუმბო: "თუმბო",
  თუმბო: "ტუმბო",

  // English, for a shopper whose keyboard is not in Georgian
  sofa: "დივან",
  couch: "დივან",
  divan: "დივან",
  armchair: "სავარძელ",
  bed: "საწოლ",
  mattress: "მატრას",
  table: "მაგიდ",
  desk: "მაგიდ",
  chair: "სკამ",
  mirror: "სარკ",
  carpet: "ხალიჩ",
  rug: "ხალიჩ",
  pillow: "ბალიშ",
  cushion: "ბალიშ",
  wardrobe: "კარად",
  closet: "კარად",
  towel: "პირსახოც",
  lamp: "სანათ",
  light: "სანათ",
  lighting: "სანათ",
  dresser: "კომოდ",
  commode: "კომოდ",
  nightstand: "თუმბო",
  blanket: "საბან",
  sheet: "ზეწარ",
  pouf: "პუფ",
};

/** How many rewritten queries are worth trying for one search. */
export const MAX_ALIAS_QUERIES = 3;

/**
 * The queries to try instead of what was typed.
 *
 * One word is replaced at a time, so „ტახტი ბეჟი" becomes „დივან ბეჟი" and
 * keeps the colour the shopper asked for. The original is never returned —
 * the caller has already tried it and found nothing.
 */
export function aliasQueries(query: string): string[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) return [];

  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const target = ALIASES[words[i]];
    if (!target) continue;
    const rewritten = [...words.slice(0, i), target, ...words.slice(i + 1)].join(" ");
    if (!out.includes(rewritten)) out.push(rewritten);
    if (out.length >= MAX_ALIAS_QUERIES) break;
  }
  return out;
}

/** Whether anything here could help — so a caller can skip the work. */
export function hasAlias(query: string): boolean {
  return aliasQueries(query).length > 0;
}
