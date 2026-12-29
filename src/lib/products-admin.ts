import "server-only";
import {
  ADMIN_CATALOGUE_TAG, deleteAdmin, insertAdmin, rpcAdmin, selectAdmin,
  selectAllAdmin, selectAllAdminCached, updateAdmin,
} from "@/lib/admin-db";
import {
  applyOverrides, cleanOverrideMap, makeOverride, overrideDrift,
  type BaseFields, type OverridableField, type OverrideMap,
} from "@/lib/overrides";
import { cleanEnglish, type EnglishField } from "@/lib/english";
import {
  foldSize, wantsDescriptionSearch, type FinderRow,
} from "@/lib/product-finder";
import { addressableSkus, type VariantFacts } from "@/lib/variants";
import { resolveSizeName } from "@/lib/size-filter";
import { dimensionSlot, isBlankMeasurement } from "@/lib/dimensions";
import { photoList, PHOTO_MAX } from "@/lib/product-photos";
import { applyGalleryPreference, type GalleryPreference } from "@/lib/product-gallery";
import { imagePreview, storageImageIndex, ownedImageIndex, type OwnedImage, type ImagePreview, type StorageImageLink } from "@/lib/product-image-storage";

/**
 * One product, as a person edits it (owner's item 2).
 *
 * Two kinds of change live here and they are deliberately different:
 *
 *   · a CORRECTION to a text field goes into `products.admin_overrides`, a
 *     column no importer reads or writes, so the next Excel upload cannot
 *     undo it. The base column keeps whatever the importers put there, which
 *     is what lets the screen show both and report drift;
 *   · COLOURS and EXTRA CATEGORIES are rows, not fields. `product_colors`
 *     and `product_extra_categories` are likewise untouched by every
 *     importer, so they need no override mechanism of their own.
 *
 * Every write is audited (§39) with the same shape the settings use, because
 * "who changed this product and when" is the first question asked when a page
 * looks wrong.
 */

export type ProductRow = BaseFields & {
  id: string;
  /**
   * The English text, typed in this panel and written straight to the column
   * (0036). No importer touches these, which is why they need no override
   * layer — see `lib/english.ts`.
   */
  name_en: string | null;
  subtitle_en: string | null;
  description_en: string | null;
  badge_en: string | null;
  sku: string;
  barcode: string | null;
  artic: string | null;
  grouping_code: string | null;
  created_at: string | null;
  updated_at: string | null;
  slug: string;
  /** what the Excel Product Master last said */
  category_id: string | null;
  subcategory_slugs: string[] | null;
  /** what a person decided instead; null = follow the import (0031) */
  admin_category_id: string | null;
  admin_subcategory_slugs: string[] | null;
  /** the photograph a person uploaded or pasted; null = use product_images */
  admin_image_url: string | null;
  /** the whole hand-set gallery (0038); `admin_image_url` is element one */
  admin_image_urls: string[] | null;
  is_visible: boolean;
  is_active: boolean;
  variant_group: string | null;
  admin_overrides: unknown;
};

export type ProductColour = { id: string; name_ka: string; hex: string; sort_order: number };
/**
 * 🔴 `label_ka`, NOT `name_ka`. This asked for `name_ka` — the column
 * `product_colors` uses — and `product_categories` has never had it. PostgREST
 * answered 400, the `.catch(note)` below turned that into an empty list, and
 * the category picker on this screen had therefore been blank since the day it
 * shipped: it looked like a product with no categories to choose from rather
 * than like a broken query.
 */
export type CategoryRow = { id: string; slug: string; label_ka: string; parent_id: string | null };

export type ProductEdit = {
  product: ProductRow;
  overrides: OverrideMap;
  drift: ReturnType<typeof overrideDrift>;
  colours: ProductColour[];
  categories: CategoryRow[];
  extra: string[];
  /** § item 5: the other products in this one's size family, if any. */
  members: { sku: string; barcode: string | null; name_ka: string; size: string | null; slug: string; visible: boolean }[];
  /**
   * The first photograph `product_images` holds, so the screen can show the
   * owner what they are replacing beside what they replaced it with.
   */
  catalogueImage: string | null;
  effectiveGallery: string[];
  cataloguePreviews: ImagePreview[];
  adminPreviews: ImagePreview[];
  imageLinksError: boolean;
  /**
   * Set when colours, categories or the size family could not be read.
   *
   * Without it the screen shows „ფერი ჯერ არ არის" on a product that has
   * three, and the next thing an admin does is add a fourth.
   */
  extrasError: string | null;
};

const COLUMNS =
  "id,sku,barcode,artic,grouping_code,slug,name_ka,subtitle_ka,description_ka,brand,material,colour_ka,size," +
  "badge_ka,seo_title,seo_description,category_id,subcategory_slugs," +
  // the English side, which this screen now types into (0036)
  "name_en,subtitle_en,description_en,badge_en," +
  // both sides of the category decision, so the screen can show them side by
  // side the way it already does for text
  "admin_category_id,admin_subcategory_slugs,admin_image_url,admin_image_urls," +
  "is_visible,is_active,variant_group,admin_overrides,created_at,updated_at";

/** Everything one editor screen needs, in one pass. */
export async function productForEdit(sku: string): Promise<ProductEdit | null> {
  const rows = await selectAdmin<ProductRow[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=${COLUMNS}&limit=1`,
  );
  const product = rows[0];
  if (!product) return null;

  let extrasError: string | null = null;
  const note = (err: unknown) => {
    extrasError ??= err instanceof Error ? err.message : String(err);
    return [];
  };
  const [colours, categories, extra, members, catalogueImages, storageLinks, ownedImages, galleryPreferences] = await Promise.all([
    selectAdmin<ProductColour[]>(
      `product_colors?product_id=eq.${product.id}&select=id,name_ka,hex,sort_order&order=sort_order,id`,
    ).catch(note) as Promise<ProductColour[]>,
    selectAdmin<CategoryRow[]>(
      "product_categories?select=id,slug,label_ka,parent_id&order=sort_order,label_ka",
    ).catch(note) as Promise<CategoryRow[]>,
    selectAdmin<{ category_id: string }[]>(
      `product_extra_categories?product_id=eq.${product.id}&select=category_id`,
    ).catch(note) as Promise<{ category_id: string }[]>,
    (product.variant_group
      ? variantGroupMembers(product.variant_group).catch(note)
      : Promise.resolve([])) as Promise<ProductEdit["members"]>,
    /**
     * The catalogue photograph, read through the same `note` as the rest: a
     * failure here must not draw „ფოტო არ არის" beside the upload box, which
     * is the sentence that would make an owner replace a picture that was
     * already there. `extrasError` puts a `<ReadFailure>` on the screen
     * instead.
     */
    selectAllAdmin<{ url: string }>(
      `product_images?product_id=eq.${product.id}&select=url`, "is_primary.desc,sort_order,id",
    ).catch(note) as Promise<{ url: string }[]>,
    selectAllAdmin<StorageImageLink>(
      `product_image_storage_links?product_id=eq.${product.id}&select=product_id,source_url,storage_path`, "source_url",
    ).catch(err=>{note(err);return null;}),
    selectAllAdmin<OwnedImage>(`product_owned_images?product_id=eq.${product.id}&select=product_id,storage_path,position`, "position,storage_path").catch(err=>{note(err);return null;}),
    selectAdmin<GalleryPreference[]>(`product_gallery_preferences?product_id=eq.${product.id}&select=product_id,ordered_paths,hidden_paths`).catch(err=>{note(err);return null;}),
  ]);

  const overrides = cleanOverrideMap(product.admin_overrides);
  const links=storageImageIndex(storageLinks??[]).get(product.id);
  const preview=(url:string)=>imagePreview(url,links,process.env.NEXT_PUBLIC_SUPABASE_URL);
  const cataloguePreviews=[...catalogueImages.map(row=>preview(row.url)),...(ownedImageIndex(ownedImages??[],process.env.NEXT_PUBLIC_SUPABASE_URL).get(product.id)??[])];
  const adminPreviews=photoList(product.admin_image_urls,product.admin_image_url).map(preview);
  const effectiveGallery=applyGalleryPreference([...adminPreviews,...cataloguePreviews].map(p=>p.previewUrl),galleryPreferences?.[0],process.env.NEXT_PUBLIC_SUPABASE_URL);
  return {
    product,
    overrides,
    // what the importers have changed underneath a correction, so the screen
    // can say so instead of hiding it
    drift: overrideDrift(product.admin_overrides, product),
    colours,
    categories,
    extra: extra.map((e) => e.category_id),
    members,
    catalogueImage: cataloguePreviews[0]?.previewUrl ?? null,
    cataloguePreviews,
    effectiveGallery,
    adminPreviews,
    imageLinksError: storageLinks===null||ownedImages===null||galleryPreferences===null,
    extrasError,
  };
}

async function audit(
  sku: string, field: string, from: string | null, to: string | null, by: string,
) {
  await insertAdmin("audit_log", {
    entity_type: "product",
    entity_id: sku,
    action: "OVERRIDE",
    field,
    old_value: from?.slice(0, 400) ?? null,
    new_value: to?.slice(0, 400) ?? null,
    changed_by: by,
    reason: "admin override",
  }).catch(() => {});
}

/**
 * Stores one correction, remembering the value it replaced.
 *
 * `base` is read from the row at this moment rather than taken from the
 * browser: a page open since yesterday would otherwise record a base that is
 * already out of date, and drift would be reported against the wrong thing.
 */
export async function setOverride(
  sku: string, field: OverridableField, value: string, by: string,
): Promise<void> {
  const rows = await selectAdmin<ProductRow[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,admin_overrides,${field}&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");

  const current = cleanOverrideMap(row.admin_overrides);
  const base = (row as Record<string, unknown>)[field];
  const next: OverrideMap = {
    ...current,
    [field]: makeOverride(value, typeof base === "string" ? base : null, by),
  };
  await updateAdmin(`products?id=eq.${row.id}`, { admin_overrides: next });
  await audit(sku, field, current[field]?.value ?? null, value, by);
}

/** Save all changed text fields in one product-row update. The edit timestamp
 * prevents a stale open form from overwriting a newer correction. */
export async function setOverridesBatch(sku:string,changes:Partial<Record<OverridableField,string>>,expectedUpdatedAt:string|null,by:string):Promise<void>{
  const rows=await selectAdmin<ProductRow[]>(`products?sku=eq.${encodeURIComponent(sku)}&select=${COLUMNS}&limit=1`);
  const row=rows[0];
  if(!row)throw Error("PRODUCT_NOT_FOUND");
  if(row.updated_at!==expectedUpdatedAt)throw Error("PRODUCT_EDIT_STALE");
  const current=cleanOverrideMap(row.admin_overrides),next:OverrideMap={...current};
  const entries=Object.entries(changes) as [OverridableField,string][];
  for(const [field,value] of entries)next[field]=makeOverride(value,row[field]??null,by);
  const version=expectedUpdatedAt===null?"is.null":"eq."+encodeURIComponent(expectedUpdatedAt);
  const updated=await updateAdmin<{id:string}[]>(`products?id=eq.${row.id}&updated_at=${version}&select=id`,{admin_overrides:next},true);
  if(updated.length!==1)throw Error("PRODUCT_EDIT_STALE");
  for(const [field,value] of entries)await audit(sku,field,current[field]?.value??null,value,by);
}

/** Drops a correction, so the field falls back to what the importers wrote. */
export async function clearOverride(
  sku: string, field: OverridableField, by: string,
): Promise<void> {
  const rows = await selectAdmin<ProductRow[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,admin_overrides&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");

  const current = cleanOverrideMap(row.admin_overrides);
  const removed = current[field]?.value ?? null;
  delete current[field];
  await updateAdmin(`products?id=eq.${row.id}`, { admin_overrides: current });
  await audit(sku, field, removed, null, by);
}

export async function addColour(
  productId: string, sku: string, name: string, hex: string, by: string,
): Promise<void> {
  await insertAdmin("product_colors", {
    product_id: productId, name_ka: name, hex, sort_order: 100,
  });
  await audit(sku, "colour", null, `${name} ${hex}`, by);
}

export async function removeColour(
  colourId: string, sku: string, label: string, by: string,
): Promise<void> {
  await deleteAdmin(`product_colors?id=eq.${colourId}`);
  await audit(sku, "colour", label, null, by);
}

export async function removeExtraCategory(
  productId: string, sku: string, categoryId: string, slug: string, by: string,
): Promise<void> {
  await deleteAdmin(
    `product_extra_categories?product_id=eq.${productId}&category_id=eq.${categoryId}`,
  );
  await audit(sku, "extra_category", slug, null, by);
}

export async function addExtraCategory(
  productId: string, sku: string, categoryId: string, slug: string, by: string,
): Promise<void> {
  await insertAdmin("product_extra_categories", {
    product_id: productId, category_id: categoryId, created_by: by,
  });
  await audit(sku, "extra_category", null, slug, by);
}

// ---------------------------------------------------------------------
// § item 5 — which products are the same thing in another size
// ---------------------------------------------------------------------

/**
 * `products.variant_group` is a plain column, not an override, because nothing
 * but these functions ever writes it — so a hand-made family is safe from
 * every importer by construction, the same way the extra categories are.
 */
export const VARIANT_GROUP_MAX = 80;

export type SizedRow = {
  sku: string;
  name_ka: string;
  size: string | null;
  variant_group: string | null;
  admin_overrides: unknown;
};

/**
 * Every visible product's name and size, for the suggestion screen.
 *
 * Reads all of them and filters in TypeScript rather than asking SQL for
 * `size=not.is.null`: a size filled in by hand lives in `admin_overrides`, so
 * a SQL filter on the base column would hide exactly the products a person has
 * already worked on. Paged, because PostgREST stops at 1,000 rows and answers
 * 200 while doing it.
 */
export async function sizedProducts(): Promise<
  { sku: string; name: string; size: string; group: string | null }[]
> {
  const rows = await selectAllAdmin<SizedRow>(
    "products?select=sku,name_ka,size,variant_group,admin_overrides" +
      "&is_visible=eq.true&is_active=eq.true",
    "sku",
  );
  const out: { sku: string; name: string; size: string; group: string | null }[] = [];
  for (const r of rows) {
    const merged = applyOverrides(
      { name_ka: r.name_ka, size: r.size } as BaseFields, r.admin_overrides,
    );
    const size = (merged.size ?? "").trim();
    if (!size) continue;
    out.push({
      sku: r.sku, name: merged.name_ka ?? r.name_ka, size, group: r.variant_group,
    });
  }
  return out;
}

/** The products already in one family, as the editor screen lists them. */
export async function variantGroupMembers(group: string): Promise<ProductEdit["members"]> {
  const members = await selectAdmin<(BaseFields & {
    id: string; sku: string; barcode: string | null; name_ka: string; size: string | null; slug: string;
    is_visible: boolean; is_active: boolean; admin_overrides: unknown;
  })[]>(
    `products?variant_group=eq.${encodeURIComponent(group)}` +
      "&select=id,sku,barcode,name_ka,size,slug,is_visible,is_active,admin_overrides&order=sku&limit=60",
  );
  if (!members.length) return [];
  const ids = members.map(m=>m.id).join(",");
  const attrs = await selectAllAdmin<{product_id:string;key_ka:string;value_ka:string}>(
    `product_attributes?product_id=in.(${ids})&group_name=eq.dimension&select=product_id,key_ka,value_ka`, "product_id,sort_order,id");
  const sizes = new Map<string,string>();
  for (const a of attrs) {
    const slot=dimensionSlot(a.key_ka);
    if(slot.kind==="slot" && slot.slot==="size" && !isBlankMeasurement(a.value_ka) && !sizes.has(a.product_id))sizes.set(a.product_id,a.value_ka);
  }
  return members.map(m=>{
    const effective=applyOverrides(m,m.admin_overrides);
    return {sku:m.sku,barcode:m.barcode,name_ka:effective.name_ka,size:resolveSizeName(sizes.get(m.id),effective.size,true),
      slug:m.slug,visible:m.is_visible&&m.is_active};
  });
}

/**
 * Puts one product in a family, or moves it to another one.
 *
 * The key is normalised the way the CHECK constraint demands — trimmed, and
 * cut to length — so a value typed with a trailing space is accepted here
 * rather than refused by the database with a message nobody can act on.
 */
export async function setVariantGroup(sku: string, group: string, by: string): Promise<void> {
  const key = group.replace(/\s+/g, " ").trim().slice(0, VARIANT_GROUP_MAX);
  if (key.length < 2) throw new Error("GROUP_TOO_SHORT");
  const rows = await selectAdmin<{ id: string; variant_group: string | null }[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,variant_group&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");
  await updateAdmin(`products?id=eq.${row.id}`, { variant_group: key });
  await audit(sku, "variant_group", row.variant_group, key, by);
}

/**
 * The English text of one field (phase 3 of the owner's GEO/ENG request).
 *
 * Written straight to the `_en` column, like `variant_group` above and for
 * the same reason: no importer reads or writes it, so there is nothing for a
 * correction to be protected from.
 *
 * Returns what was stored, so the screen shows the value as the database has
 * it — trimmed, and NULL where the box was cleared — rather than what was
 * typed. A person who pastes a name with a trailing space should see what the
 * shop will show.
 */
export async function setEnglish(
  sku: string, field: EnglishField, raw: unknown, by: string,
): Promise<string | null> {
  const value = cleanEnglish(field, raw);
  const rows = await selectAdmin<Record<string, unknown>[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,${field}&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");
  const was = typeof row[field] === "string" ? (row[field] as string) : null;
  // nothing to write, nothing to audit: two tabs open on one product would
  // otherwise fill the trail with changes that changed nothing
  if (was === value) return value;
  await updateAdmin(`products?id=eq.${row.id}`, { [field]: value });
  await audit(sku, field, was, value, by);
  return value;
}

/** Takes a product out of its family; its page then offers no sizes again. */
export async function clearVariantGroup(sku: string, by: string): Promise<void> {
  const rows = await selectAdmin<{ id: string; variant_group: string | null }[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,variant_group&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");
  await updateAdmin(`products?id=eq.${row.id}`, { variant_group: null });
  await audit(sku, "variant_group", row.variant_group, null, by);
}

/**
 * Confirms a whole suggested family in one write.
 *
 * One `in.(…)` update rather than a loop: a family half-written because the
 * fourth request failed would show a size selector missing a size, which is
 * worse than not offering one. The audit rows are written afterwards and are
 * allowed to fail — the grouping itself is already recorded in the column.
 */
export async function applyVariantGroup(
  group: string, skus: string[], by: string,
): Promise<number> {
  const key = group.replace(/\s+/g, " ").trim().slice(0, VARIANT_GROUP_MAX);
  if (key.length < 2) throw new Error("GROUP_TOO_SHORT");
  const take = skus.map((s) => s.trim()).filter(Boolean).slice(0, 40);
  if (take.length < 2) throw new Error("GROUP_TOO_SMALL");
  const list = take.map((s) => `"${s.replace(/[",()]/g, "")}"`).join(",");
  await updateAdmin(`products?sku=in.(${list})`, { variant_group: key });
  for (const sku of take) await audit(sku, "variant_group", null, key, by);
  return take.length;
}

// ---------------------------------------------------------------------
// Moving a product, and giving it a photograph (owner's requests, 2026-11-12)
// ---------------------------------------------------------------------

/**
 * Puts a product in a different category.
 *
 * 🔴 WRITTEN TO `admin_category_id`, NEVER TO `category_id`. The Excel Product
 * Master sets `category_id` from the spreadsheet's `category_slug` on every
 * upload (0010), so a move written to the base column would be undone by the
 * next import with nothing on any screen to explain why the sofa went back.
 * The generated `effective_category_id` (0031) is what the site reads, so this
 * one write moves the product on its own page, in the listing, in the menu
 * counts and in the sitemap at the same moment.
 *
 * The subcategories go with it, and they have to: a product moved into
 * „საძინებელი" while still carrying `sofa-3` would be filed under a
 * subcategory that category does not have, and the sidebar would offer a
 * filter that finds it in a place it is not. Passing an empty list is a
 * legitimate answer — „in the category, under none of its subcategories".
 */
export async function setHomeCategory(
  sku: string, categoryId: string, subSlugs: string[], by: string,
): Promise<void> {
  const rows = await selectAdmin<ProductRow[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,admin_category_id&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");

  await updateAdmin(`products?id=eq.${row.id}`, {
    admin_category_id: categoryId,
    admin_subcategory_slugs: subSlugs,
  });
  await audit(sku, "home_category", row.admin_category_id, categoryId, by);
}

/** Drops the hand decision, so the product follows the spreadsheet again. */
export async function clearHomeCategory(sku: string, by: string): Promise<void> {
  const rows = await selectAdmin<ProductRow[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,admin_category_id&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");

  await updateAdmin(`products?id=eq.${row.id}`, {
    admin_category_id: null,
    admin_subcategory_slugs: null,
  });
  await audit(sku, "home_category", row.admin_category_id, null, by);
}

/**
 * Takes a product off the shop, or puts it back (owner's request,
 * 2026-11-19).
 *
 * Until this existed, `is_visible` could only be changed by uploading a
 * Product Master spreadsheet with a visibility column — so „hide this one
 * product" meant preparing a file, and the panel could only PRINT
 * „დამალული" next to a product it had no way to unhide.
 *
 * It writes `is_visible` and nothing else; `visibility.ts` explains why
 * `is_active` is not the panel's to touch, and this refuses rather than
 * writing a flag that would have no effect.
 *
 * Nothing is deleted and nothing is lost: the row, its photographs, its
 * corrections and its order history all stay exactly as they are, and the
 * switch is its own undo.
 */
export async function setVisibility(
  sku: string, visible: boolean, by: string,
): Promise<{ changed: boolean }> {
  const rows = await selectAdmin<{ id: string; is_visible: boolean; is_active: boolean }[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,is_visible,is_active&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");
  // read from the row at this moment, not from the browser: a page left open
  // since yesterday would otherwise decide against a state that has changed
  if (!row.is_active) throw new Error("PRODUCT_INACTIVE");
  if (row.is_visible === visible) return { changed: false };

  await updateAdmin(`products?id=eq.${row.id}`, { is_visible: visible });
  await audit(sku, "is_visible", String(row.is_visible), String(visible), by);
  return { changed: true };
}

/**
 * Replaces the whole hand-set gallery (owner's request, 2026-11-21).
 *
 * ONE WRITE FOR THE WHOLE LIST. The panel stages adds, removals and reorders
 * in the browser and publishes them together, so an owner who replaces three
 * photographs makes one change to the row, one entry in the trail and one
 * refresh of the shop — instead of five, each of which was briefly the live
 * gallery.
 *
 * It does not remove anything the brand published. `product_images` is the
 * record of what the catalogue shipped, and an owner adding their own
 * photographs has not said the brand's are wrong — they stay in the gallery,
 * behind. Restoring is therefore always possible and never needs a backup.
 *
 * 🔴 ONLY THE ARRAY IS WRITTEN. Migration 0038's trigger sets
 * `admin_image_url` to its first element; writing the scalar here as well
 * would be the second definition of a rule that already has one, and the one
 * that could drift.
 */
export async function setAdminImages(
  sku: string, urls: string[], by: string,
): Promise<void> {
  const rows = await selectAdmin<ProductRow[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,admin_image_url,admin_image_urls&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");

  const before = photoList(row.admin_image_urls, row.admin_image_url);
  await updateAdmin(`products?id=eq.${row.id}`, { admin_image_urls: urls });
  await audit(sku, "images", trail(before), trail(urls), by);
}

/** The trail reads a list, not a JSON blob — it is read by a person. */
function trail(urls: string[]): string | null {
  return urls.length === 0 ? null : `${urls.length}: ${urls.join(" ")}`;
}

/**
 * Sets the photograph shown FIRST, keeping any others behind it.
 *
 * This is the shape the two bulk importers speak — a spreadsheet gives one
 * address per product — so they keep calling it, and a product that already
 * has a hand-set gallery does not lose it when a photo file is imported over
 * the main shot.
 */
export async function setAdminImage(
  sku: string, url: string, by: string,
): Promise<void> {
  const rows = await selectAdmin<ProductRow[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,admin_image_url,admin_image_urls&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");

  const before = photoList(row.admin_image_urls, row.admin_image_url);
  const after = [url, ...before.filter((u) => u !== url)].slice(0, PHOTO_MAX);
  await updateAdmin(`products?id=eq.${row.id}`, { admin_image_urls: after });
  await audit(sku, "images", trail(before), trail(after), by);
}

/** Back to the catalogue's own photographs: the hand-set list is emptied. */
export async function clearAdminImage(sku: string, by: string): Promise<void> {
  const rows = await selectAdmin<ProductRow[]>(
    `products?sku=eq.${encodeURIComponent(sku)}&select=id,admin_image_url,admin_image_urls&limit=1`,
  );
  const row = rows[0];
  if (!row) throw new Error("PRODUCT_NOT_FOUND");

  const before = photoList(row.admin_image_urls, row.admin_image_url);
  await updateAdmin(`products?id=eq.${row.id}`, { admin_image_urls: [] });
  await audit(sku, "images", trail(before), null, by);
}

// ---------------------------------------------------------------------
// The finder: the whole catalogue, filterable (owner's request, 2026-11-13)
// ---------------------------------------------------------------------

/**
 * Every product, as the finder lists and filters it.
 *
 * Reads the whole catalogue rather than a window, for the same reason
 * `coverage()` does: the question is „show me everything in this category",
 * and an answer over the first 1,000 rows is the silent truncation this
 * project has already paid for twice. `selectAllAdmin` pages it, ordered by a
 * unique column.
 *
 * Hidden and inactive products are included and labelled. A product is often
 * hidden precisely because something about it is wrong, which is exactly when
 * somebody comes here looking for it.
 *
 * 🔴 THE MERGE HAPPENS HERE, NOT IN SQL. Name, subtitle, description and size
 * are read through `applyOverrides`, so a product renamed by hand is findable
 * by its new name and a size typed by hand is offered as a size filter. A
 * PostgREST `ilike` on the base columns would miss every product somebody has
 * already corrected — the ones most likely to be looked up again.
 *
 * The categories are the EFFECTIVE ones (0031): where the owner put the
 * product, not where the spreadsheet filed it.
 */
export type FinderData = {
  rows: FinderRow[];
  /** slug → Georgian label, for the two category filters */
  categories: Map<string, string>;
  subs: Map<string, { label: string; parent: string }>;
  /** set when the colours could not be read — the filter then offers none */
  coloursError: string | null;
  /**
   * Set when the description half of the text filter did not run.
   *
   * Reported rather than swallowed: a text search that silently matched names
   * only would return four products where there are forty, and look like an
   * answer. The screen says so and the list below it is still usable.
   */
  textError: string | null;
};

/** `description_ka` comes from `BaseFields` for typing only — it is not selected. */
type FinderProductRow = BaseFields & {
  id: string;
  sku: string;
  barcode?: string | null;
  artic?: string | null;
  grouping_code?: string | null;
  variant_group?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  colour_ka: string | null;
  is_visible: boolean;
  is_active: boolean;
  effective_category_id: string | null;
  effective_subcategory_slugs: string[] | null;
  admin_overrides: unknown;
};

/**
 * How long the finder may reuse a catalogue read.
 *
 * A minute, and every write that could change the list clears the tag, so in
 * practice the owner never sees a stale row — this only stops a chip click
 * from costing another 2.7 seconds.
 */
export const FINDER_TTL = 60;

export async function finderCatalogue(query = ""): Promise<FinderData> {
  let coloursError: string | null = null;
  let textError: string | null = null;

  /**
   * 🔴 `description_ka` IS NOT IN THIS SELECT, on purpose.
   *
   * Descriptions average ~480 bytes over 4,355 products — ~2.1 MB read from a
   * database in another region, on every click of every filter chip, to
   * support one half of one filter. The description search is one extra
   * `select=sku` query below, and a description somebody has CORRECTED is
   * already here inside `admin_overrides`.
   */
  const [products, categories, colourRows, described] = await Promise.all([
    selectAllAdminCached<FinderProductRow>(
      "products?select=id,sku,barcode,artic,grouping_code,name_ka,subtitle_ka,brand,material," +
        "colour_ka,size,badge_ka,seo_title,seo_description,is_visible,is_active," +
        "effective_category_id,effective_subcategory_slugs,admin_overrides,created_at,updated_at,variant_group",
      "sku", FINDER_TTL, ADMIN_CATALOGUE_TAG,
    ),
    selectAllAdminCached<CategoryRow>(
      "product_categories?select=id,slug,label_ka,parent_id", "id",
      FINDER_TTL, ADMIN_CATALOGUE_TAG,
    ),
    /**
     * The curated colour rows for the whole catalogue, in one read.
     *
     * honest-read-ok: a failure here is reported to the screen and the colour
     * filter offers only the products' own `colour_ka` words — it must not
     * draw an empty colour list that reads as „this shop has no colours".
     */
    selectAllAdminCached<{ product_id: string; name_ka: string }>(
      "product_colors?select=product_id,name_ka", "product_id",
      FINDER_TTL, ADMIN_CATALOGUE_TAG,
    ).catch((err: unknown) => {
      coloursError = err instanceof Error ? err.message : String(err);
      return [];
    }),
    // The skus whose description contains the query — the only part of the
    // text filter that cannot be answered from the rows above. A failure is
    // reported to the screen, never turned into „no matches".
    wantsDescriptionSearch(query)
      ? selectAllAdmin<{ sku: string }>(
          `products?select=sku&description_ka=ilike.${
            encodeURIComponent(`*${query.replace(/[(),*"\\]/g, " ")}*`)
          }`,
          "sku",
        ).catch((err: unknown) => {
          textError = err instanceof Error ? err.message : String(err);
          return [] as { sku: string }[];
        })
      : Promise.resolve([] as { sku: string }[]),
  ]);
  const textHits = new Set(described.map((d) => d.sku));

  const colours = new Map<string, string[]>();
  for (const row of colourRows) {
    const list = colours.get(row.product_id);
    if (list) list.push(row.name_ka);
    else colours.set(row.product_id, [row.name_ka]);
  }

  const slugOf = new Map(categories.map((c) => [c.id, c.slug]));
  const labels = new Map<string, string>();
  const subs = new Map<string, { label: string; parent: string }>();
  for (const c of categories) {
    if (c.parent_id === null) labels.set(c.slug, c.label_ka);
    else {
      const parent = slugOf.get(c.parent_id);
      if (parent) subs.set(c.slug, { label: c.label_ka, parent });
    }
  }

  const rows: FinderRow[] = products.map((p) => {
    const merged = applyOverrides(p as BaseFields, p.admin_overrides);
    const corrections = cleanOverrideMap(p.admin_overrides);
    const name = merged.name_ka ?? p.barcode ?? "—";
    const own = (merged.colour_ka ?? "").trim();
    const curated = colours.get(p.id) ?? [];
    return {
      sku: p.sku,
      barcode: p.barcode ?? null,
      artic: p.artic ?? null,
      grouping_code: p.grouping_code ?? null,
      variantGroup: p.variant_group ?? null,
      productId: p.id,
      createdAt: p.created_at ?? null,
      updatedAt: p.updated_at ?? null,
      active: p.is_active,
      name,
      size: foldSize(merged.size),
      colours: own ? [...curated, own] : curated,
      category: p.effective_category_id ? slugOf.get(p.effective_category_id) ?? "" : "",
      subs: p.effective_subcategory_slugs ?? [],
      visible: p.is_visible && p.is_active,
      corrected: Object.keys(corrections).length > 0,
      textHit: textHits.has(p.sku),
      // the description appears here only when it was corrected by hand — the
      // imported one is matched by the database, see `textHit`
      haystack: [name, merged.subtitle_ka, corrections.description_ka?.value, p.sku]
        .filter(Boolean).join(" ").toLocaleLowerCase("ka-GE"),
    };
  });

  return { rows, categories: labels, subs, coloursError, textError };
}

// ---------------------------------------------------------------------
// Managing the variant families from the groups screen
// (owner's request, 2026-11-14)
// ---------------------------------------------------------------------

export type GroupMember = {
  sku: string;
  name: string;
  size: string;
  colour: string;
  price: number | null;
  visible: boolean;
};

export type VariantGroupView = {
  key: string;
  members: GroupMember[];
  /** members the two pickers cannot single out — they keep their own card */
  twins: string[];
  /** the widest price gap inside the family, as a ratio; 1 when all equal */
  priceSpread: number;
};

/**
 * Every group that exists, with its members — the screen the owner manages
 * families from.
 *
 * Reads the whole catalogue because a group's members are scattered through
 * it, and the same cached read the finder uses, so opening this screen after
 * the finder costs nothing.
 *
 * The price is included for one reason: a family whose members' prices are far
 * apart is usually not one item in several colours but several items that were
 * named alike — a mirror at ₾399 beside a nightstand at ₾699. The screen says
 * so and the owner decides; nothing is undone automatically.
 */
export async function variantGroups(): Promise<VariantGroupView[]> {
  const [rows, prices] = await Promise.all([
    selectAllAdminCached<FinderProductRow & { variant_group: string | null }>(
      "products?select=id,sku,name_ka,subtitle_ka,brand,material,colour_ka,size,badge_ka," +
        "seo_title,seo_description,is_visible,is_active,effective_category_id," +
        "effective_subcategory_slugs,admin_overrides,variant_group" +
        "&variant_group=not.is.null",
      "sku", FINDER_TTL, ADMIN_CATALOGUE_TAG,
    ),
    // honest-read-ok: a missing price list leaves the spread at 1 and the
    // screen simply does not flag anything — it never invents a figure
    selectAllAdminCached<{ sku: string; price: number }>(
      "v_active_prices?select=sku,price", "sku", FINDER_TTL, ADMIN_CATALOGUE_TAG,
    ).catch(() => []),
  ]);
  const priceOf = new Map(prices.map((p) => [p.sku, Number(p.price)]));

  const byKey = new Map<string, GroupMember[]>();
  const facts = new Map<string, VariantFacts[]>();
  for (const r of rows) {
    const key = (r.variant_group ?? "").trim();
    if (!key) continue;
    const merged = applyOverrides(r as BaseFields, r.admin_overrides);
    const member: GroupMember = {
      sku: r.sku,
      name: merged.name_ka ?? r.sku,
      size: foldSize(merged.size),
      colour: (merged.colour_ka ?? "").trim(),
      price: priceOf.get(r.sku) ?? null,
      visible: r.is_visible && r.is_active,
    };
    byKey.set(key, [...(byKey.get(key) ?? []), member]);
    facts.set(key, [
      ...(facts.get(key) ?? []),
      { sku: r.sku, slug: r.sku, group: key, size: member.size, colour: member.colour },
    ]);
  }

  return [...byKey.entries()]
    .map(([key, members]) => {
      const addressable = addressableSkus(facts.get(key) ?? []);
      const known = members.map((m) => m.price).filter((p): p is number => p !== null && p > 0);
      return {
        key,
        members: members.sort((a, b) => a.sku.localeCompare(b.sku)),
        twins: members.filter((m) => !addressable.has(m.sku)).map((m) => m.sku),
        priceSpread: known.length > 1 ? Math.max(...known) / Math.min(...known) : 1,
      };
    })
    .sort((a, b) => b.members.length - a.members.length || a.key.localeCompare(b.key, "ka"));
}

/** Counts what the automatic grouping would do, or does it (migration 0034). */
export function autogroupVariants(by: string, dryRun: boolean) {
  return rpcAdmin<{ dry_run: boolean; families: number; products: number }>(
    "autogroup_variants", { p_by: by, p_dry: dryRun },
  );
}

/**
 * The photograph each of these products currently has set by hand.
 *
 * Read for the bulk import's preview so that re-running the same file reports
 * „უცვლელი" instead of rewriting every row — an import that always claims to
 * have changed 400 products teaches its reader to ignore the number.
 */
export async function currentAdminImages(skus: string[]): Promise<Map<string, string | null>> {
  const take = skus.map((s) => s.trim()).filter(Boolean).slice(0, 200);
  if (take.length === 0) return new Map();
  const list = take.map((s) => `"${s.replace(/[",()]/g, "")}"`).join(",");
  const rows = await selectAdmin<{ sku: string; admin_image_url: string | null }[]>(
    `products?select=sku,admin_image_url&sku=in.(${list})`,
  );
  return new Map(rows.map((r) => [r.sku, r.admin_image_url]));
}

/** Fetch covers only for the visible page. Manual cover wins over imported photos. */
export async function finderCovers(rows: FinderRow[]): Promise<Map<string,string>> {
  const ids = rows.map(r => r.productId).filter((id): id is string => !!id && /^[a-f0-9-]{36}$/i.test(id));
  if (!ids.length) return new Map();
  const list = ids.join(",");
  const [manual, images, storageLinks, ownedImages, galleryPreferences] = await Promise.all([
    selectAllAdmin<{ id: string; admin_image_url: string | null; admin_image_urls: string[] | null }>(
      `products?id=in.(${list})&select=id,admin_image_url,admin_image_urls`, "id"),
    selectAllAdmin<{ id: string; product_id: string; url: string; is_primary: boolean; sort_order: number }>(
      `product_images?product_id=in.(${list})&select=id,product_id,url,is_primary,sort_order`, "id"),
    selectAllAdmin<StorageImageLink>(`product_image_storage_links?product_id=in.(${list})&select=product_id,source_url,storage_path`, "product_id,source_url"),
    selectAllAdmin<OwnedImage>(`product_owned_images?product_id=in.(${list})&select=product_id,storage_path,position`, "product_id,position,storage_path"),
    selectAllAdmin<GalleryPreference>(`product_gallery_preferences?product_id=in.(${list})&select=product_id,ordered_paths,hidden_paths`, "product_id"),
  ]);
  const galleries=new Map<string,string[]>();
  for(const image of images.sort((a,b)=>Number(b.is_primary)-Number(a.is_primary)||a.sort_order-b.sort_order||String(a.id).localeCompare(String(b.id)))){
    const gallery=galleries.get(image.product_id)??[];
    gallery.push(image.url);galleries.set(image.product_id,gallery);
  }
  const links=storageImageIndex(storageLinks);
  const owned=ownedImageIndex(ownedImages,process.env.NEXT_PUBLIC_SUPABASE_URL);
  const preferences=new Map(galleryPreferences.map(p=>[p.product_id,p]));
  const covers=new Map<string,string>();
  for(const p of manual){
    const base=[...photoList(p.admin_image_urls,p.admin_image_url),...(galleries.get(p.id)??[])].map(url=>imagePreview(url,links.get(p.id),process.env.NEXT_PUBLIC_SUPABASE_URL).previewUrl);
    const gallery=applyGalleryPreference([...base,...(owned.get(p.id)??[]).map(i=>i.previewUrl)],preferences.get(p.id),process.env.NEXT_PUBLIC_SUPABASE_URL);
    if(gallery[0])covers.set(p.id,gallery[0]);
  }
  return covers;
}
