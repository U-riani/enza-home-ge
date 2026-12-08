/**
 * Whether a product is on the shop, and whether the owner can change that.
 *
 * Pure, and in its own module, because this is the one admin action whose
 * mistake a customer sees instantly — a product vanishing from the shop, or
 * refusing to come back — and because the rule has two flags in it, which is
 * exactly the kind of thing that gets half-remembered at the call site.
 *
 * TWO FLAGS, ONE ANSWER. The storefront reads
 * `is_visible=eq.true&is_active=eq.true` (`VISIBLE` in `lib/catalogue.ts`),
 * and the anonymous key's row-level security policy says the same thing
 * (`using (is_visible and is_active)`, migration 0001). So a hidden product is
 * not merely filtered out of a listing — the shop's database connection
 * cannot read it at all.
 *
 * 🔴 WHICH IS WHY THE SWITCH ONLY TOUCHES `is_visible`. `is_active` is the
 * importers' word for „this product still exists in the business"; it arrives
 * from the Product Master file and nothing in the panel sets it. If the switch
 * wrote both, turning a product back on would silently also overrule a
 * deactivation that came from the business's own data. So on an inactive
 * product the switch refuses and says why, rather than appearing to work and
 * leaving the product invisible with „visible" written next to it.
 */

export type VisibilityState =
  /** on the shop now */
  | "live"
  /** hidden by hand or by the import; the switch can bring it back */
  | "hidden"
  /** deactivated in the business's data; the switch cannot overrule that */
  | "inactive";

export function visibilityState(isVisible: boolean, isActive: boolean): VisibilityState {
  if (!isActive) return "inactive";
  return isVisible ? "live" : "hidden";
}

/** Can the owner change this from the panel, and if not, why not. */
export function visibilityBlock(state: VisibilityState): string | null {
  return state === "inactive"
    ? "პროდუქტი არააქტიურია — ეს მონაცემი იმპორტიდან მოდის და პანელიდან არ იცვლება."
    : null;
}

export const VISIBILITY_LABEL: Record<VisibilityState, string> = {
  live: "ჩანს საიტზე",
  hidden: "დამალულია — საიტზე არ ჩანს",
  inactive: "არააქტიურია — საიტზე არ ჩანს",
};

/**
 * What the shop does the moment this is saved.
 *
 * Shown next to the switch before it is touched, because „it disappears from
 * the shop" and „it disappears from search results too" are different sizes of
 * decision and the owner should know which one they are making.
 */
export const VISIBILITY_EFFECT: Record<"show" | "hide", string> = {
  show: "გამოჩნდება კატალოგში, ძებნაში და თავის გვერდზე.",
  hide: "გაქრება კატალოგიდან, ძებნიდან და რეკომენდაციებიდან; მისი გვერდი 404-ს დააბრუნებს. შეკვეთების ისტორია არ იცვლება.",
};
