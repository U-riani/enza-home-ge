import type { ImportMode, VersionCounts } from "@/lib/datasets";
import type { PriceRecord } from "@/lib/pricing-types";
import type { PriceParse } from "./price";

/**
 * Turns a parsed price file into the change list the owner approves.
 *
 * Nothing here writes: it compares the upload against whatever is currently
 * active and produces the preview. Publishing happens only after the owner
 * confirms what this function reports.
 */

export type PriceChange = {
  sku: string;
  name: string;
  oldPrice: number | null;
  newPrice: number | null;
  oldWas: number | null;
  newWas: number | null;
  kind: "price" | "discount" | "both" | "unchanged" | "cleared" | "new";
};

export type PricePreview = {
  mode: ImportMode;
  counts: VersionCounts;
  changes: PriceChange[];
  /** catalogue products the upload did not mention */
  missingSkus: string[];
  warnings: string[];
};

const same = (a: number | null, b: number | null) =>
  (a ?? null) === (b ?? null);

export function buildPricePreview(
  parse: PriceParse,
  current: Map<string, { price: number; oldPrice: number | null }>,
  catalogue: { sku: string; name: string }[],
  mode: ImportMode,
): PricePreview {
  const counts: VersionCounts = { ...parse.counts };
  const nameOf = new Map(catalogue.map((p) => [p.sku, p.name]));
  const incoming = new Map(parse.records.map((r) => [r.sku, r]));
  const changes: PriceChange[] = [];
  const warnings: string[] = [];

  counts.changed = 0;
  counts.discountChanged = 0;
  counts.unchanged = 0;

  for (const rec of parse.records) {
    const cur = current.get(rec.sku) ?? null;
    const priceMoved = !cur || cur.price !== rec.price;
    const wasMoved = !cur || !same(cur.oldPrice, rec.oldPrice);
    let kind: PriceChange["kind"] = "unchanged";
    if (!cur) kind = "new";
    else if (priceMoved && wasMoved) kind = "both";
    else if (priceMoved) kind = "price";
    else if (wasMoved) kind = "discount";

    if (priceMoved) counts.changed += 1;
    if (wasMoved) counts.discountChanged += 1;
    if (!priceMoved && !wasMoved) counts.unchanged += 1;

    changes.push({
      sku: rec.sku,
      name: nameOf.get(rec.sku) ?? rec.sku,
      oldPrice: cur?.price ?? null,
      newPrice: rec.price,
      oldWas: cur?.oldPrice ?? null,
      newWas: rec.oldPrice,
      kind,
    });
  }

  const missingSkus = catalogue.map((p) => p.sku).filter((s) => !incoming.has(s));
  counts.missing = missingSkus.length;

  if (mode === "full" && missingSkus.length > 0) {
    warnings.push(
      `სრული სიის რეჟიმში ${missingSkus.length} პროდუქტი ფაილში არ არის — მათი ფასი გასუფთავდება და საიტზე კატალოგის ფასი დაბრუნდება.`,
    );
    for (const sku of missingSkus) {
      const cur = current.get(sku);
      if (!cur) continue;
      changes.push({
        sku, name: nameOf.get(sku) ?? sku,
        oldPrice: cur.price, newPrice: null,
        oldWas: cur.oldPrice, newWas: null,
        kind: "cleared",
      });
    }
  }
  if (mode === "partial" && missingSkus.length > 0) {
    warnings.push(
      `${missingSkus.length} პროდუქტი ფაილში არ არის — მათი ამჟამინდელი ფასი უცვლელი დარჩება.`,
    );
  }
  if (parse.hasDiscountPercent && !parse.hasOldPrice) {
    warnings.push(
      "ფაილში მხოლოდ ფასდაკლების პროცენტია, ძველი ფასის სვეტის გარეშე. პროცენტი არ გამოიყენება — ფასდაკლების საჩვენებლად საჭიროა „ძველი ფასი“ სვეტი.",
    );
  }
  for (const s of parse.suspects) {
    warnings.push(
      s.inCatalogue
        ? `ყურადღება — არტიკული ${s.sku} (მწკრივი ${s.row}): ${s.reason}. ფასი აიტვირთება ფასდაკლების გარეშე.`
        : `ყურადღება — არტიკული ${s.sku} (მწკრივი ${s.row}): ${s.reason}. ეს პროდუქტი ჩვენს კატალოგში არ არის, ამიტომ არ აიტვირთება — შესამოწმებელია თქვენს ფაილში.`,
    );
  }
  if (parse.skippedSheets?.length) {
    warnings.push(
      `წაკითხულია მხოლოდ ფურცელი „${parse.sheetName}“. გამოტოვებულია: ${parse.skippedSheets.join(", ")}.`,
    );
  }
  if (counts.unmatched > 0) {
    warnings.push(`${counts.unmatched} მწკრივი კატალოგში ვერ მოიძებნა და იგნორირებული იქნება.`);
  }

  return { mode, counts, changes, missingSkus, warnings };
}

/**
 * The records that will be stored if the owner confirms.
 *
 * In `partial` mode the upload is merged over the active version so untouched
 * products keep their price. In `full` mode the upload becomes the whole
 * dataset, which is the only way a removed promotion can actually disappear.
 */
export function resolvePriceRecords(
  parse: PriceParse,
  current: Map<string, PriceRecord>,
  mode: ImportMode,
): PriceRecord[] {
  if (mode === "full") return parse.records.map((r) => ({ ...r }));
  const merged = new Map(current);
  for (const r of parse.records) merged.set(r.sku, { ...r });
  return [...merged.values()];
}
