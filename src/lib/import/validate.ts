import type { Dataset } from "@/lib/datasets";

/**
 * Server-side re-validation before anything is published.
 *
 * The browser parses the workbook and builds the preview, so the records that
 * arrive here have already been checked once. They are checked again on the
 * way in, because preview and publish are separate requests and only this one
 * can write. Anything malformed rejects the whole payload — a partial publish
 * is never attempted.
 */

export type ValidateResult =
  | { ok: true; records: unknown[] }
  | { ok: false; error: string; details: string[] };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const money = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;

const wholeNonNeg = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;

export function validateRecords(
  dataset: Dataset,
  raw: unknown[],
  knownSkus: Set<string>,
): ValidateResult {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: "ჩანაწერები ცარიელია — ვერსია არ შეიქმნა.", details: [] };
  }
  if (raw.length > 20_000) {
    return { ok: false, error: "ძალიან ბევრი ჩანაწერი.", details: [] };
  }

  const details: string[] = [];
  const seen = new Set<string>();
  const out: unknown[] = [];

  raw.forEach((r, i) => {
    const at = `#${i + 1}`;
    if (!isObj(r)) { details.push(`${at}: ჩანაწერი არ იკითხება`); return; }
    const sku = typeof r.sku === "string" ? r.sku.trim() : "";
    if (!sku) { details.push(`${at}: SKU ცარიელია`); return; }
    if (!knownSkus.has(sku)) { details.push(`${at}: ${sku} — კატალოგში არ არის`); return; }
    if (seen.has(sku)) { details.push(`${at}: ${sku} — დუბლიკატი`); return; }
    seen.add(sku);

    if (dataset === "pricing") {
      if (!money(r.price) || (r.price as number) <= 0) {
        details.push(`${at}: ${sku} — ფასი არასწორია`); return;
      }
      const old = r.oldPrice;
      if (old !== null && old !== undefined && !money(old)) {
        details.push(`${at}: ${sku} — ძველი ფასი არასწორია`); return;
      }
      if (typeof old === "number" && old <= (r.price as number)) {
        // not a promotion: store it as absent rather than render a 0% discount
        out.push({ sku, price: r.price, oldPrice: null, currency: "GEL" });
        return;
      }
      out.push({ sku, price: r.price, oldPrice: old ?? null, currency: "GEL" });
      return;
    }

    if (dataset === "inventory") {
      if (!wholeNonNeg(r.quantity) || !wholeNonNeg(r.onHand) || !wholeNonNeg(r.reserved)) {
        details.push(`${at}: ${sku} — რაოდენობა არასწორია`); return;
      }
      if ((r.quantity as number) > (r.onHand as number)) {
        details.push(`${at}: ${sku} — გასაყიდი რაოდენობა ნაშთზე მეტია`); return;
      }
      out.push({
        sku,
        quantity: r.quantity, onHand: r.onHand, reserved: r.reserved,
        warehouses: Array.isArray(r.warehouses) ? r.warehouses : [],
        warehouseStatus: "ok",
      });
      return;
    }

    // master
    const t = r.productionType;
    if (t !== null && t !== "MTS" && t !== "MTO") {
      details.push(`${at}: ${sku} — წარმოების ტიპი უნდა იყოს MTS ან MTO`); return;
    }
    if (typeof r.orderable !== "boolean") {
      details.push(`${at}: ${sku} — შეკვეთადობა არასწორია`); return;
    }
    if (r.orderable && t === null) {
      details.push(`${at}: ${sku} — შეკვეთადს ტიპი აკლია`); return;
    }
    out.push({
      sku,
      productCode: typeof r.productCode === "string" ? r.productCode : sku,
      orderable: r.orderable,
      productionType: r.orderable ? t : null,
    });
  });

  if (details.length) {
    return {
      ok: false,
      error: `${details.length} ჩანაწერი ვერ გაიარა შემოწმებას — არცერთი ცვლილება არ შენახულა.`,
      details: details.slice(0, 25),
    };
  }
  return { ok: true, records: out };
}
