/**
 * What an ERP content import would actually change (owner's item 2, step 3).
 *
 * Only ONE field survived step 0's diagnostic. Measured on the 2,372 linked
 * products: `size` is filled for 1,280 of them with clean values
 * (`200x220`, `160x200`, `Single`) and no Turkish; `color` is empty on every
 * one — and holds exactly one value in the whole 3,685-product ERP;
 * `attributes` is empty everywhere; `category_name` is 100% English; and
 * `product_name_ge` is not Georgian at all. So this plans sizes and nothing
 * else, and the importer it feeds writes `products.size` and nothing else.
 *
 * It never looks at `admin_overrides`: a correction wins at read time, so the
 * base column is free to keep whatever the ERP says. That is the whole point
 * of the override layer — the importer does not have to know it exists.
 *
 * Pure, so the counts an admin approves are the counts that will be written.
 */

export type ErpSize = { product_id: string; size: string | null };
export type OurProduct = { sku: string; apex_product_code: string | null; size: string | null };

export type SizeChange = {
  sku: string;
  from: string | null;
  to: string;
};

export type SizePlan = {
  /** rows the ERP offered for products we have linked */
  considered: number;
  /** products that have no size yet and would get one */
  fills: SizeChange[];
  /** products whose size would be replaced by a different one */
  changes: SizeChange[];
  /** already identical — nothing to do */
  unchanged: number;
  /** the ERP had nothing to say */
  empty: number;
  /** ERP rows whose product we have not linked */
  unlinked: number;
  /**
   * How many distinct sizes the ERP offers, as written and folded to one
   * case. The gap is the decision this planner deliberately does NOT take:
   * `240X220` and `240x220` are the same shelf to a person and two different
   * strings to a database, and rewriting an identifier is the owner's call.
   */
  distinct: { asWritten: number; caseFolded: number };
};

export function planSizes(erp: ErpSize[], ours: OurProduct[]): SizePlan {
  const byCode = new Map<string, OurProduct>();
  for (const p of ours) {
    if (p.apex_product_code) byCode.set(p.apex_product_code, p);
  }

  const fills: SizeChange[] = [];
  const changes: SizeChange[] = [];
  const written = new Set<string>();
  const folded = new Set<string>();
  let unchanged = 0;
  let empty = 0;
  let unlinked = 0;
  let considered = 0;

  for (const row of erp) {
    const ours_ = byCode.get(row.product_id);
    if (!ours_) {
      unlinked += 1;
      continue;
    }
    considered += 1;

    const size = (row.size ?? "").trim();
    if (!size) {
      empty += 1;
      continue;
    }
    written.add(size);
    folded.add(size.toLowerCase());

    const current = (ours_.size ?? "").trim();
    if (current === size) {
      unchanged += 1;
    } else if (!current) {
      fills.push({ sku: ours_.sku, from: null, to: size });
    } else {
      changes.push({ sku: ours_.sku, from: current, to: size });
    }
  }

  return {
    considered,
    fills,
    changes,
    unchanged,
    empty,
    unlinked,
    distinct: { asWritten: written.size, caseFolded: folded.size },
  };
}

/** The rows an import would send, newest intent first: fills, then changes. */
export function planRows(plan: SizePlan): { sku: string; size: string }[] {
  return [...plan.fills, ...plan.changes].map((c) => ({ sku: c.sku, size: c.to }));
}
