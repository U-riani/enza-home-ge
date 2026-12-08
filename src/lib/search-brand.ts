/**
 * Searching for the shop itself, or for the house brands.
 *
 * Somebody who types „ENZA" on enzahome.ge is not looking for a product
 * called Enza — they are asking to see the brand's range. Until now they got
 * nothing at all, because the search matches product names, SKUs and
 * subtitles, and no product name contains the word.
 *
 * The brand IS in the database: counted over the 3,204 visible products,
 * `Enza Home` 1,009 · `Yataş Bedding` 1,007 · `Yatas Bedding` 765 ·
 * `Yatas Enza` 282 · none 141. Note the two spellings of Yataş — the term
 * below stops before the ş/s so one query finds both.
 *
 * The brand stays OUT of `Product`: it is used to filter the query and never
 * travels to the browser, so no listing payload grows by a field no card
 * draws. See `searchByBrand` in `catalogue.ts`.
 */

export type BrandMatch = {
  /** the ILIKE fragment matched against `products.brand` */
  term: string;
  /** what to tell the customer we searched for */
  label: string;
};

const BRANDS: Record<string, BrandMatch> = {
  enza: { term: "enza", label: "Enza Home" },
  enzahome: { term: "enza", label: "Enza Home" },
  "enza home": { term: "enza", label: "Enza Home" },
  ენზა: { term: "enza", label: "Enza Home" },
  "ენზა ჰოუმი": { term: "enza", label: "Enza Home" },
  "ენზა ჰოუმ": { term: "enza", label: "Enza Home" },
  yatas: { term: "yata", label: "Yataş" },
  "yataş": { term: "yata", label: "Yataş" },
  იათასი: { term: "yata", label: "Yataş" },
  იათაში: { term: "yata", label: "Yataş" },
  bedding: { term: "bedding", label: "Yataş Bedding" },
  "yatas bedding": { term: "bedding", label: "Yataş Bedding" },
  "yataş bedding": { term: "bedding", label: "Yataş Bedding" },
};

/**
 * The brand a query is asking for, or null.
 *
 * The WHOLE query has to be the brand. „enza დივანი" is a question about
 * sofas and is answered by the ordinary search; answering it with 1,291
 * products of every kind would be worse than the honest „nothing found".
 */
export function brandTermFor(query: string): BrandMatch | null {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (q.length < 4) return null;
  return BRANDS[q] ?? null;
}
