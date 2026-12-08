import "server-only";
import {
  insertAdmin, rpcAdmin, selectAdmin, updateAdmin,
} from "@/lib/admin-db";
import { categoryHolds as holds, type CategoryRow } from "@/lib/category-shape";

/**
 * The categories themselves, managed by hand (owner's request, 2026-11-12).
 *
 * Everything here writes `product_categories`, which until 0031 nothing but a
 * migration had ever written. Three rules shape this module:
 *
 * 🔴 THE SLUG IS THE ADDRESS. `/products/soft` is a category's slug, and it is
 * in the sitemap, in every internal link and in whatever a customer has
 * bookmarked or a search engine has indexed. So a slug is chosen ONCE, when
 * the category is created, and the panel does not offer to change it: renaming
 * is `label_ka`, which is what the owner actually means by „name" — the
 * Georgian words on the menu — and costs nothing.
 *
 * 🔴 NOTHING IS DELETED OUT FROM UNDER PRODUCTS. The foreign keys already say
 * so (`on delete restrict` on `products.category_id`, `admin_category_id`,
 * `product_extra_categories` and `parent_id`), so a dangerous delete is
 * impossible rather than discouraged. What this module adds is the ANSWER: the
 * counts are read first, so the owner is told „37 პროდუქტია შიგნით" instead of
 * being shown a Postgres foreign-key violation.
 *
 * 🔴 HIDING IS NOT DELETING, AND IT IS USUALLY WHAT IS WANTED. `is_active =
 * false` takes a category out of the menu, the routes and the sitemap while
 * the products keep their place in it, so nothing has to be moved first and
 * the decision is reversible. The screen offers it beside the delete.
 */

export type { CategoryRow } from "@/lib/category-shape";
export {
  categoryCanBecomeChild, categoryHolds, categoryTreeOrder,
} from "@/lib/category-shape";

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const LABEL_MAX = 60;

/**
 * The whole tree with everything a deletion would collide with, counted —
 * plus the English label (0036), which the view does not carry.
 *
 * Two reads rather than a migration: `v_admin_categories` lists its columns
 * explicitly, so exposing `label_en` through it would mean replacing a view
 * the panel depends on. 68 rows read by primary key cost nothing, and the
 * screen that shows them was already waiting on the view.
 */
export async function listCategories(): Promise<CategoryRow[]> {
  const [rows, english] = await Promise.all([
    selectAdmin<Omit<CategoryRow, "label_en">[]>(
      "v_admin_categories?select=*&order=sort_order,label_ka",
    ),
    selectAdmin<{ id: string; label_en: string | null; is_system: boolean }[]>(
      "product_categories?select=id,label_en,is_system",
    ),
  ]);
  const byId = new Map(english.map((e) => [e.id, e]));
  return rows.map((row) => ({
    ...row,
    label_en: byId.get(row.id)?.label_en ?? null,
    // 0040; false for anything the second read did not reach, which is the
    // safe answer — an unknown row is an ordinary one, not an undeletable one
    is_system: byId.get(row.id)?.is_system ?? false,
  }));
}

async function audit(
  slug: string, action: string, from: string | null, to: string | null, by: string,
) {
  await insertAdmin("audit_log", {
    entity_type: "category",
    entity_id: slug,
    action,
    field: null,
    old_value: from?.slice(0, 400) ?? null,
    new_value: to?.slice(0, 400) ?? null,
    changed_by: by,
    reason: "admin category",
  }).catch(() => {});
}

export type Outcome = { ok: true } | { ok: false; error: string };

export async function createCategory(
  parentId: string | null, slug: string, label: string, by: string,
): Promise<Outcome> {
  if (!SLUG_RE.test(slug)) {
    return { ok: false, error: "მისამართი მხოლოდ ლათინური ასოები, ციფრები და დეფისი (მაგ. new-sofas)." };
  }
  if (label.trim().length < 2 || label.trim().length > LABEL_MAX) {
    return { ok: false, error: `სახელი 2-დან ${LABEL_MAX} სიმბოლომდე.` };
  }

  /**
   * The database enforces „one slug per parent" (0001), and that constraint is
   * the authority. This read exists only so the refusal names the category
   * that is in the way instead of quoting a constraint name at the owner.
   */
  const clash = await selectAdmin<{ label_ka: string }[]>(
    `product_categories?slug=eq.${encodeURIComponent(slug)}` +
      `&parent_id=${parentId ? `eq.${parentId}` : "is.null"}&select=label_ka&limit=1`,
  );
  if (clash.length > 0) {
    return { ok: false, error: `ეს მისამართი უკვე უკავია: „${clash[0].label_ka}".` };
  }

  // new categories go to the end of their level rather than to the front,
  // where they would silently displace the menu the shop already has
  const siblings = await selectAdmin<{ sort_order: number }[]>(
    `product_categories?parent_id=${parentId ? `eq.${parentId}` : "is.null"}` +
      "&select=sort_order&order=sort_order.desc&limit=1",
  );
  const sort = (siblings[0]?.sort_order ?? 0) + 10;

  await insertAdmin("product_categories", {
    parent_id: parentId, slug, label_ka: label.trim(), sort_order: sort, is_active: true,
  });
  await audit(slug, "CREATE", null, label.trim(), by);
  return { ok: true };
}

export async function renameCategory(
  id: string, slug: string, label: string, was: string, by: string,
): Promise<Outcome> {
  if (label.trim().length < 2 || label.trim().length > LABEL_MAX) {
    return { ok: false, error: `სახელი 2-დან ${LABEL_MAX} სიმბოლომდე.` };
  }
  await updateAdmin(`product_categories?id=eq.${id}`, { label_ka: label.trim() });
  await audit(slug, "RENAME", was, label.trim(), by);
  return { ok: true };
}

/**
 * The English label of one category (phase 3).
 *
 * Written straight to `label_en`, like the product's English text and for the
 * same reason: no importer writes that column. An empty box clears it and the
 * menu falls back to Georgian on /en — which is the state all 65 categories
 * are in today.
 *
 * 🔴 THE FASTEST WAY TO FILL THESE IS NOT THIS SCREEN. The ERP mirror's own
 * `category_name` is 100% English (measured in `lib/erp/content-plan.ts`), so
 * 65 labels are one import rather than 65 typings. This exists for the one
 * the owner wants worded differently.
 */
export async function setCategoryEnglish(
  id: string, slug: string, label: string, was: string | null, by: string,
): Promise<Outcome> {
  const value = label.replace(/\s+/g, " ").trim();
  if (value.length > LABEL_MAX) {
    return { ok: false, error: `სახელი მაქსიმუმ ${LABEL_MAX} სიმბოლო.` };
  }
  const next = value.length === 0 ? null : value;
  if (next === was) return { ok: true };
  await updateAdmin(`product_categories?id=eq.${id}`, { label_en: next });
  await audit(slug, "RENAME_EN", was, next, by);
  return { ok: true };
}

export async function setCategoryActive(
  id: string, slug: string, active: boolean, by: string,
): Promise<Outcome> {
  await updateAdmin(`product_categories?id=eq.${id}`, { is_active: active });
  await audit(slug, active ? "SHOW" : "HIDE", null, null, by);
  return { ok: true };
}

export async function setCategoryOrder(
  id: string, slug: string, order: number, by: string,
): Promise<Outcome> {
  if (!Number.isInteger(order) || order < 0 || order > 9999) {
    return { ok: false, error: "რიგი 0-დან 9999-მდე მთელი რიცხვი." };
  }
  await updateAdmin(`product_categories?id=eq.${id}`, { sort_order: order });
  await audit(slug, "ORDER", null, String(order), by);
  return { ok: true };
}

/**
 * Moves a category to another parent, or to the top level (owner's request,
 * 2026-11-14).
 *
 * All of the work is in `move_category` (0033), and it is there rather than
 * here for one reason: a move has to rewrite the PRODUCTS as well, or they
 * fall off the site — a top-level category moved under another one takes its
 * products into a row the storefront can no longer draw, and a subcategory
 * moved to a new parent leaves its products behind in the old one. Two
 * requests from a browser could leave exactly that state half-applied, so the
 * database does both in one transaction.
 *
 * Every refusal is the database's, and each one is named rather than inferred
 * from a message, so a wording change there cannot turn a refusal into
 * „ვერ შეინახა".
 */
const MOVE_REFUSALS: Record<string, string> = {
  CATEGORY_NOT_FOUND: "კატეგორია ვერ მოიძებნა.",
  PARENT_NOT_FOUND: "მშობელი კატეგორია ვერ მოიძებნა.",
  CATEGORY_OWN_PARENT: "კატეგორია თავის თავში ვერ ჩადგება.",
  PARENT_IS_SUBCATEGORY:
    "კატეგორიის ხე ორდონიანია — ქვეკატეგორიის ქვეშ ჩადგმა არ შეიძლება.",
  HAS_CHILDREN:
    "ამ კატეგორიას ქვეკატეგორიები აქვს — ქვეკატეგორიად ვერ გახდება. "
    + "ჯერ მისი ქვეკატეგორიები გადაიტანეთ.",
  SLUG_TAKEN: "ამ ადგილას ასეთი მისამართი უკვე უკავია.",
};

export async function moveCategory(
  id: string, parentId: string | null, by: string,
): Promise<Outcome & { moved?: number }> {
  let result: { moved: number; unchanged: boolean };
  try {
    result = await rpcAdmin<{ moved: number; unchanged: boolean }>("move_category", {
      p_category: id, p_parent: parentId, p_by: by,
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const hit = Object.keys(MOVE_REFUSALS).find((key) => raw.includes(key));
    if (hit) return { ok: false, error: MOVE_REFUSALS[hit] };
    throw err;
  }
  // the function writes its own audit row, products and all — nothing to add
  return { ok: true, moved: result?.moved ?? 0 };
}

/**
 * Removes a category and rehomes whatever pointed at it (owner's request,
 * 2026-12-02).
 *
 * 🔴 ONE TRANSACTION, IN THE DATABASE. This used to be a read of the counts
 * followed by a `delete`, with the refusals computed in between — so a
 * product moved into the category by somebody else between the two calls was
 * decided against a stale number, and four foreign keys stood ready to turn
 * that into a raw Postgres error. `delete_category` (0040) reads, rewrites
 * and deletes in one statement, and the numbers it returns are what actually
 * happened rather than what was true a moment earlier.
 *
 * 🔴 AND IT DOES NOT MEAN THE SAME THING AT BOTH LEVELS. A top-level
 * category's products move to „სხვა“, because the row they belong to is
 * about to stop existing. A subcategory's products stay in their parent and
 * lose only this slug — moving them to „სხვა“ because a filter chip was
 * removed would empty real categories. The function states both; this is only
 * the caller.
 */
const DELETE_REFUSALS: Record<string, string> = {
  CATEGORY_NOT_FOUND: "კატეგორია ვერ მოიძებნა.",
  CATEGORY_IS_SYSTEM:
    "„სხვა“ სისტემური კატეგორიაა და არ იშლება — სწორედ იქ გადადის წაშლილი კატეგორიის პროდუქტები.",
  HAS_CHILDREN: "ჯერ წაშალეთ ან გადაიტანეთ ქვეკატეგორიები.",
  FALLBACK_MISSING:
    "კატეგორია „სხვა“ ვერ მოიძებნა — წაშლა შეჩერებულია, რომ პროდუქტები არ დაიკარგოს.",
};

export type DeleteResult = {
  moved: number;
  unslugged: number;
  extras: number;
  wasTopLevel: boolean;
  label: string;
};

export async function deleteCategory(
  id: string, by: string,
): Promise<Outcome & { result?: DeleteResult }> {
  let result: DeleteResult;
  try {
    result = await rpcAdmin<DeleteResult>("delete_category", {
      p_category: id, p_by: by,
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const hit = Object.keys(DELETE_REFUSALS).find((key) => raw.includes(key));
    if (hit) return { ok: false, error: DELETE_REFUSALS[hit] };
    throw err;
  }
  // the function writes its own audit row, with the counts in it
  return { ok: true, result };
}
