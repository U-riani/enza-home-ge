import type { InventoryRecord } from "@/data/inventory";
import type { MasterRecord } from "@/data/master";
import type { PriceRecord } from "@/lib/pricing-types";

/**
 * The three business datasets the owner maintains, and the shape each version
 * is stored in.
 *
 * They are deliberately separate keys in storage as well as separate types:
 * publishing one dataset writes only that dataset's blobs, so a price upload
 * physically cannot alter stock or MTS/MTO, and vice versa.
 */

export const DATASETS = ["pricing", "inventory", "master"] as const;
export type Dataset = (typeof DATASETS)[number];

export const DATASET_LABEL: Record<Dataset, string> = {
  pricing: "ფასები",
  inventory: "მარაგები",
  master: "MTS / MTO",
};

/** Whether an upload replaces the whole dataset or only the rows it contains. */
export type ImportMode = "full" | "partial";

export const MODE_LABEL: Record<ImportMode, string> = {
  full: "სრული სია — ფაილში არ არსებული პროდუქტები გასუფთავდება",
  partial: "ნაწილობრივი — მხოლოდ ფაილში არსებული პროდუქტები განახლდება",
};

export type VersionCounts = {
  rows: number;
  matched: number;
  unmatched: number;
  invalid: number;
  duplicate: number;
  changed: number;
  discountChanged: number;
  unchanged: number;
  /** catalogue products the file did not mention */
  missing: number;
};

export type VersionMeta = {
  id: string;
  dataset: Dataset;
  fileName: string;
  publishedAt: string;
  publishedBy: string;
  mode: ImportMode;
  recordCount: number;
  counts: VersionCounts;
  /** set when this version was created by restoring an earlier one */
  restoredFrom?: string;
};

export type RecordFor<D extends Dataset> =
  D extends "pricing" ? PriceRecord :
  D extends "inventory" ? InventoryRecord :
  MasterRecord;

export type Snapshot<D extends Dataset = Dataset> = {
  meta: VersionMeta;
  records: RecordFor<D>[];
};

export const EMPTY_COUNTS: VersionCounts = {
  rows: 0, matched: 0, unmatched: 0, invalid: 0, duplicate: 0,
  changed: 0, discountChanged: 0, unchanged: 0, missing: 0,
};

/** Version ids sort lexicographically into chronological order. */
export function newVersionId(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

/** Whether a path segment names one of the three datasets. */
export function isDataset(v: string): v is Dataset {
  return (DATASETS as readonly string[]).includes(v);
}
