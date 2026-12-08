/**
 * Can the ERP tell us which products are the same thing in another size?
 *
 * Item 5 asks for a size selector on the product page. The catalogue says
 * sizes are SEPARATE products — „მატრასი 070x120" (1065684) and
 * „მატრასი 060x120" (1065687) are two rows with their own SKUs, prices and
 * stock — so the selector has to move between siblings, not relabel one
 * product. That needs a grouping key, and before inventing one it is worth
 * asking whether the ERP already has it: `enza_products.master_product_id`
 * is documented as "optional parent/master product identifier".
 *
 * This profiles that column against our linked catalogue. Pure, so the answer
 * can be read without a database.
 */

export type VariantRow = {
  product_id: string;
  size: string | null;
  master_product_id: string | null;
};

export type Linked = { sku: string; apex_product_code: string | null };

export type VariantProfile = {
  /** ERP rows for products we have linked */
  linkedRows: number;
  /** of those, how many carry a master id at all */
  withMaster: number;
  /** master ids seen */
  groups: number;
  /** groups with more than one of OUR products in them */
  groupsWithSiblings: number;
  /** our products that would get a size selector */
  productsInSiblingGroups: number;
  /** groups whose members all have different sizes — the usable case */
  cleanGroups: number;
  /** groups where two members share a size, which a selector cannot show */
  collidingGroups: number;
  /** a few real groups, so a person can judge */
  samples: { master: string; members: { sku: string; size: string }[] }[];
};

export function profileVariants(erp: VariantRow[], ours: Linked[]): VariantProfile {
  const skuByCode = new Map<string, string>();
  for (const p of ours) {
    if (p.apex_product_code) skuByCode.set(p.apex_product_code, p.sku);
  }

  const byMaster = new Map<string, { sku: string; size: string }[]>();
  let linkedRows = 0;
  let withMaster = 0;

  for (const row of erp) {
    const sku = skuByCode.get(row.product_id);
    if (!sku) continue;
    linkedRows += 1;

    const master = (row.master_product_id ?? "").trim();
    if (!master) continue;
    withMaster += 1;

    const size = (row.size ?? "").trim();
    const list = byMaster.get(master) ?? [];
    list.push({ sku, size });
    byMaster.set(master, list);
  }

  let groupsWithSiblings = 0;
  let productsInSiblingGroups = 0;
  let cleanGroups = 0;
  let collidingGroups = 0;
  const samples: VariantProfile["samples"] = [];

  for (const [master, members] of byMaster) {
    if (members.length < 2) continue;
    groupsWithSiblings += 1;
    productsInSiblingGroups += members.length;

    const sizes = new Set(members.map((m) => m.size));
    if (sizes.size === members.length) cleanGroups += 1;
    else collidingGroups += 1;

    if (samples.length < 6) {
      samples.push({ master, members: members.slice(0, 6) });
    }
  }

  return {
    linkedRows,
    withMaster,
    groups: byMaster.size,
    groupsWithSiblings,
    productsInSiblingGroups,
    cleanGroups,
    collidingGroups,
    samples,
  };
}
