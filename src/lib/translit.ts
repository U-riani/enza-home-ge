/**
 * Georgian words typed on a Latin keyboard.
 *
 * The catalogue is written in Georgian, and the search matches `name_ka`,
 * `sku` and `subtitle_ka` with ILIKE — so „დივანი" finds six products and
 * `divani` finds nothing at all. Georgians routinely type the Latin form, and
 * on 2026-10-22 every one of those searches was a dead end: `divani`,
 * `magida`, `skami`, `matrasi`, `karada`, `satsoli`, `khalicha` → 0 results,
 * while all seven Georgian spellings returned products.
 *
 * WHAT THIS IS NOT. It is not a translator and it does not guess at meaning:
 * it rewrites letters, and several Latin letters stand for more than one
 * Georgian one (`t` is თ or ტ, `k` is კ or ქ, `ts` is ც or წ). So it returns
 * a short, ORDERED list of spellings — most likely first — and the caller
 * tries them until one finds something. A wrong spelling finds nothing, which
 * is exactly what the visitor already had.
 */

/** Latin → Georgian, best guess first. Digraphs are matched before letters. */
const DIGRAPHS: Record<string, string[]> = {
  kh: ["ხ"],
  gh: ["ღ"],
  sh: ["შ"],
  ch: ["ჩ", "ჭ"],
  ts: ["ც", "წ"],
  dz: ["ძ"],
  zh: ["ჟ"],
  th: ["თ"],
};

const LETTERS: Record<string, string[]> = {
  a: ["ა"], b: ["ბ"], c: ["ც", "წ"], d: ["დ"], e: ["ე"], f: ["ფ"],
  g: ["გ", "ღ"], h: ["ჰ", "ხ"], i: ["ი"], j: ["ჯ", "ჟ"], k: ["კ", "ქ"],
  l: ["ლ"], m: ["მ"], n: ["ნ"], o: ["ო"], p: ["პ", "ფ"], q: ["ქ", "ყ"],
  r: ["რ"], s: ["ს"], t: ["თ", "ტ"], u: ["უ"], v: ["ვ"], w: ["წ"],
  x: ["ხ"], y: ["ყ", "ი"], z: ["ზ"],
};

/** Beyond this the list stops being a shortlist and starts being a guess. */
const MAX_SPELLINGS = 6;

/** True when the text is worth transliterating at all. */
export function looksLatin(query: string): boolean {
  const q = query.trim();
  if (q.length < 3) return false;
  // anything already Georgian is left alone
  if (/[Ⴀ-ჿ]/.test(q)) return false;
  // a SKU is digits; transliterating it would be nonsense
  if (!/[a-z]{3}/i.test(q)) return false;
  return true;
}

/**
 * Georgian spellings of a Latin word, most likely first.
 *
 * Returns an empty list for anything that is not plausibly a Georgian word
 * typed in Latin, so a caller can simply skip the fallback.
 */
export function georgianSpellings(query: string, max = MAX_SPELLINGS): string[] {
  if (!looksLatin(query)) return [];

  // one word is the useful case; a phrase is transliterated word by word
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let spellings: string[] = [""];

  for (let w = 0; w < words.length; w++) {
    const options = spellWord(words[w], max);
    if (options.length === 0) return [];
    const next: string[] = [];
    for (const prefix of spellings) {
      for (const option of options) {
        if (next.length >= max) break;
        next.push(prefix ? `${prefix} ${option}` : option);
      }
    }
    spellings = next;
  }
  return spellings;
}

/** Every spelling of one word, first choices first, capped. */
function spellWord(word: string, max: number): string[] {
  let out: string[] = [""];
  for (let i = 0; i < word.length; ) {
    const pair = word.slice(i, i + 2);
    const options = DIGRAPHS[pair] ?? LETTERS[word[i]];
    if (!options) {
      // a character this does not know — a digit, a dash — is dropped rather
      // than invented, because inventing one would change the word
      i += 1;
      continue;
    }
    i += DIGRAPHS[pair] ? 2 : 1;
    const next: string[] = [];
    for (const prefix of out) {
      for (const letter of options) {
        if (next.length >= max) break;
        next.push(prefix + letter);
      }
    }
    out = next;
  }
  return out.filter((s) => s.length > 0);
}
