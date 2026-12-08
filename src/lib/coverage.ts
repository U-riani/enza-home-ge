/**
 * How much of the catalogue the ERP can actually reach (§10).
 *
 * The link between the two systems is `products.apex_product_code`, and
 * 1,983 of 4,355 products do not have one — their stock will never arrive, no
 * matter how well the nightly sync runs. That is a data problem in somebody
 * else's system, so the only useful thing this software can do is name the
 * rows precisely enough for them to be fixed.
 *
 * Pure and data-free: the grouping below is the judgement, and the judgement
 * is what deserves a test.
 */

export type CoverageProduct = {
  sku: string;
  name_ka: string;
  brand: string | null;
  is_visible: boolean;
  is_active: boolean;
  /** true when a published price exists, so a customer could buy it today */
  priced: boolean;
};

export type CoverageGroup = "selling" | "visible" | "dormant";

export const GROUP_LABEL: Record<CoverageGroup, string> = {
  selling: "იყიდება ახლა — მარაგის მონაცემის გარეშე",
  visible: "საიტზე ჩანს, ფასი არ აქვს",
  dormant: "დამალული ან გამორთული",
};

export const GROUP_NOTE: Record<CoverageGroup, string> = {
  selling:
    "ეს პროდუქტები კლიენტს ახლავე შეუძლია შეიძინოს, მაგრამ მარაგი უცნობია — "
    + "ყოველი შეკვეთა ხელით შემოწმებას მოითხოვს (§24). აქედან დაიწყეთ.",
  visible:
    "ჩანს კატალოგში, მაგრამ ფასის გარეშე შეკვეთა ვერ გაფორმდება — "
    + "ERP-ის კოდი მაშინ დასჭირდება, როცა ფასი გამოქვეყნდება.",
  dormant:
    "საიტზე არ ჩანს, ანუ დღეს არაფერზე მოქმედებს. ERP-ის კოდი მაშინ, "
    + "როცა პროდუქტი დაბრუნდება.",
};

/**
 * Which group an unlinked product belongs to.
 *
 * The order matters: a product a customer can buy today is the urgent one. A
 * flat list of 1,983 rows is a list nobody starts; three groups with the
 * first one small enough to act on is a task.
 */
export function groupOf(product: CoverageProduct): CoverageGroup {
  if (!product.is_visible || !product.is_active) return "dormant";
  return product.priced ? "selling" : "visible";
}

export type CoverageSummary = {
  products: number;
  linked: number;
  unlinked: number;
  groups: Record<CoverageGroup, number>;
  /** share of the catalogue the nightly sync can reach, 0–100 */
  percentLinked: number;
};

export function summarise(
  totalProducts: number,
  linked: number,
  unlinked: CoverageProduct[],
): CoverageSummary {
  const groups: Record<CoverageGroup, number> = { selling: 0, visible: 0, dormant: 0 };
  for (const product of unlinked) groups[groupOf(product)] += 1;
  return {
    products: totalProducts,
    linked,
    unlinked: unlinked.length,
    groups,
    percentLinked: totalProducts === 0
      ? 0
      : Math.round((linked / totalProducts) * 1000) / 10,
  };
}

