import "server-only";
import { insertAdmin, rpcAdmin, selectAdmin, updateAdmin } from "@/lib/admin-db";
import type { MasterRow } from "@/lib/import/productMaster";
import type { GroupedMasterRow, CompositionPlanItem } from "@/lib/import/master-compositions";

export type { MasterRow };

/**
 * Product Master import — specification §8, §9, §10, §48.
 *
 * The admin's browser parses the workbook (it already loads SheetJS for the
 * price list) and posts rows here in chunks. They are staged, classified by
 * the database, shown back as a preview, and applied only on a second
 * explicit action — so what the admin approves is what gets written.
 *
 * Prices are not part of this. A price reaches a customer only through a
 * published pricing version; a column in a product spreadsheet is not a
 * published price, and conflating the two is exactly how an unconfirmed
 * number ends up in front of a buyer.
 */

export type ImportCounts = {
  total: number;
  created: number;
  updated: number;
  unchanged: number;
  invalid: number;
  duplicate: number;
  compositions?: CompositionPlanItem[];
  media?: {matched_products:number;images:number;missing_products:number;extra_images:number;sample:{sku:string;status:string;images:number;paths:string[];has_gallery:boolean;extra:number}[]};
};

export type ImportBatch = {
  id: string;
  file_name: string;
  mode: string;
  status: "STAGED" | "APPLIED" | "CANCELLED";
  uploaded_by: string;
  rows_total: number;
  rows_created: number;
  rows_updated: number;
  rows_unchanged: number;
  rows_invalid: number;
  rows_duplicate: number;
  created_at: string;
  applied_at: string | null;
  composition_import_plan?: CompositionPlanItem[] | null;
};

export type StagedRow = {
  row_number: number;
  sku: string | null;
  barcode: string | null;
  apex_product_code: string | null;
  name_ka: string | null;
  status: string | null;
  message: string | null;
};

/** PostgREST sends one array; chunking keeps a 4,000-row file off a size limit. */
const CHUNK = 500;

const exactText = (v: unknown): string | null => typeof v === "string" ? v.trim() || null : null;

const text = (v: unknown, max = 400): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};

export async function createBatch(fileName: string, by: string, mode: "full" | "partial") {
  const rows = await insertAdmin<{ id: string }[]>(
    "import_batches",
    { file_name: fileName.slice(0, 200), uploaded_by: by.slice(0, 80), mode, barcode_identity: true },
    true,
  );
  return rows[0].id;
}

export async function stageRows(batchId: string, rows: GroupedMasterRow[]): Promise<number> {
  let written = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK).map((r) => ({
      batch_id: batchId,
      row_number: r.rowNumber,
      raw: r.raw ?? {},
      sku: null, // resolved by the database, never supplied by the workbook
      barcode: r.barcode ?? null,
      artic: r.artic ?? null,
      grouping_code: r.groupingCode ?? null,
      requested_components: r.components,
      requested_secondary_code: r.secondaryCode ?? null,
      name_ka: text(r.name, 300),
      subtitle_ka: text(r.subtitle, 300),
      description_ka: text(r.description, 4000),
      brand: text(r.brand, 120),
      material: text(r.material, 200),
      colour_ka: text(r.colour, 120),
      category_slug: text(r.category, 80),
      subcategory_slugs: r.subcategories?.length ? r.subcategories.slice(0, 20) : null,
      seo_title: text(r.seoTitle, 200),
      seo_description: text(r.seoDescription, 400),
      is_visible: typeof r.isVisible === "boolean" ? r.isVisible : null,
      is_active: typeof r.isActive === "boolean" ? r.isActive : null,
      name_en: exactText(r.nameEn),
      subtitle_en: exactText(r.subtitleEn),
      description_en: exactText(r.descriptionEn),
      colour_en: exactText(r.colourEn),
      collection: exactText(r.collection),
      size: exactText(r.size),
      variant_group: exactText(r.variantGroup),
      badge_ka: exactText(r.badge),
      badge_en: exactText(r.badgeEn),
    }));
    await insertAdmin("import_rows", chunk);
    written += chunk.length;
  }
  return written;
}

export function previewBatch(batchId: string) {
  return rpcAdmin<ImportCounts>("preview_composition_master", { p_batch: batchId });
}

export function applyBatch(batchId: string, by: string) {
  return rpcAdmin<{ created: number; updated: number; images_attached: number; drafts_saved: number }>("apply_composition_master", {
    p_batch: batchId,
    p_by: by,
  });
}

export async function cancelBatch(batchId: string) {
  await updateAdmin(`import_batches?id=eq.${batchId}&status=eq.STAGED`, { status: "CANCELLED" });
}

export function getBatch(batchId: string) {
  return selectAdmin<ImportBatch[]>(`import_batches?id=eq.${batchId}&select=*`).then((r) => r[0] ?? null);
}

export function listBatches(limit = 20) {
  return selectAdmin<ImportBatch[]>(
    `import_batches?select=*&order=created_at.desc&limit=${limit}`,
  );
}

/** The rows an admin needs to look at: anything that is not a clean match. */
export function listProblemRows(batchId: string, limit = 100) {
  return selectAdmin<StagedRow[]>(
    `import_rows?batch_id=eq.${batchId}&status=in.(invalid,duplicate)` +
      `&select=row_number,sku,barcode,apex_product_code,name_ka,status,message` +
      `&order=row_number&limit=${limit}`,
  );
}

export function listSampleRows(batchId: string, status: string, limit = 20) {
  return selectAdmin<StagedRow[]>(
    `import_rows?batch_id=eq.${batchId}&status=eq.${status}` +
      `&select=row_number,sku,barcode,apex_product_code,name_ka,status,message` +
      `&order=row_number&limit=${limit}`,
  );
}

export type ApexCoverage = {
  products: number;
  with_apex_code: number;
  with_barcode: number;
  visible_without_apex_code: number;
};

/**
 * How far the APEX join is from being usable (§10).
 *
 * Shown on the import screen because it is the number that decides whether the
 * ERP integration can start: with no codes mapped there is nothing to join on,
 * however complete the rest of the catalogue is.
 */
export function apexCoverage() {
  return selectAdmin<ApexCoverage[]>("v_apex_coverage?select=*").then((r) => r[0] ?? null);
}
