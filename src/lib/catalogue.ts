import "server-only";
import { cache } from "react";
import type { CardProduct, Dimensions, Product, ProductColor } from "@/data/product-shape";
import type { CatalogueCounts } from "@/lib/CatalogueProvider";
import { inList, selectAll, selectSome } from "@/lib/supabase";
import { searchProducts } from "@/lib/catalog";
import { aliasQueries } from "@/lib/search-alias";
import { brandTermFor } from "@/lib/search-brand";
import { dimensionSlot, isBlankMeasurement } from "@/lib/dimensions";
import { localisedCatalogue, localisedCatalogueList } from "@/lib/catalogue-terms";
import { currentLocale } from "@/lib/locale-server";
import { colourFromName } from "@/lib/colour-names";
import { georgianSpellings } from "@/lib/translit";
import { applyOverrides, cleanOverrideMap, withAdminImages } from "@/lib/overrides";
import { resolveSizeName } from "@/lib/size-filter";
import { photoList } from "@/lib/product-photos";
import { applyGalleryPreference, type GalleryPreference } from "@/lib/product-gallery";
import { resolveProductImages, storageImageIndex, ownedImageIndex, appendOwnedImages, type OwnedImage, type StorageImageLink } from "@/lib/product-image-storage";
import { variantFactsOf, type VariantFacts } from "@/lib/variants";
import {
  extraMembers, isHomeMember, mergeListingRows, type ExtraListingRow,
} from "@/lib/extra-listings";

/**
 * The catalogue, read from Supabase.
 *
 * This replaces the compiled array in `src/data/products.ts` as the source the
 * storefront renders. That file stays in the repository because the migration
 * still references it and the tests use it, but nothing customer-facing reads
 * it any more.
 *
 * `price` and `oldPrice` are mapped as 0 / null and are MEANINGLESS here. A
 * price only ever comes from `priceFor()` / `usePrice()`, which read the
 * published pricing version. `tests/no-price-bypass.sh` keeps it that way.
 */

type ProductRow = {
  id: string;
  slug: string;
  sku: string;
  name_ka: string;
  subtitle_ka: string | null;
  description_ka: string | null;
  badge_ka: string | null;
  is_new: boolean;
  is_featured: boolean;
  video_url: string | null;
  features_ka: string[] | null;
  /**
   * The English siblings (migration 0036). NULL on every row until somebody
   * types one in, and `localised()` then falls back to the Georgian — which
   * is why an untranslated catalogue reads correctly on /en instead of
   * reading blank.
   */
  name_en?: string | null;
  colour_en?: string | null;
  subtitle_en?: string | null;
  description_en?: string | null;
  features_en?: string[] | null;
  badge_en?: string | null;
  /**
   * Where the product actually is, and what it is actually called in the
   * sidebar. Both are the generated columns from migration 0031 — the base
   * `category_id` / `subcategory_slugs` are what the spreadsheet last said
   * and are deliberately NOT read here, or a product moved by hand would
   * show its new category on its page and its old one in the listing.
   */
  effective_subcategory_slugs: string[] | null;
  effective_category_id: string | null;
  size?: string | null;
  colour_ka?: string | null;
  variant_group?: string | null;
  admin_overrides?: unknown;
  /** A photograph set by hand; it goes in front of `product_images`. */
  admin_image_url?: string | null;
  /** The whole hand-set gallery (0038); `admin_image_url` is its first element. */
  admin_image_urls?: string[] | null;
};

type ImageRow = { product_id: string; url: string; sort_order: number };
type ColorRow = { product_id: string; name_ka: string; hex: string; sort_order: number };
type AttrRow = {
  product_id: string; group_name: string; key_ka: string; value_ka: string; sort_order: number;
  key_en?: string | null; value_en?: string | null;
};
type CategoryRow = { id: string; slug: string; parent_id: string | null };
type CountRow = { category_slug: string | null; subcategory_slug: string | null; n: number };

/**
 * Which row each measurement belongs to — and which keys are refused — lives
 * in `lib/dimensions.ts`, with the arithmetic that proves three of the ERP's
 * English labels are false. It is a plain module so those rules can be tested;
 * this file reads nothing but the answer.
 */

/**
 * Loads and assembles the whole catalogue.
 *
 * `cache()` deduplicates this within one render pass, and `selectAll` layers
 * Next's fetch cache on top, so a full static build pays for it once rather
 * than once per page.
 *
 * Returns an empty array when the database is unreachable. Every caller then
 * renders an empty catalogue, which is visibly wrong and therefore noticed —
 * far better than falling back to a stale compiled copy and quietly serving
 * last month's prices and stock.
 */
/**
 * How long a catalogue read stays in Next's data cache.
 *
 * Longer than the 5 minutes prices use, and deliberately so: prices change when
 * the owner publishes a version and must appear quickly, while the catalogue
 * itself changes on a migration run. Every page on the site revalidates on the
 * price clock, and before this each of those revalidations re-read the
 * catalogue too.
 */
const CATALOGUE_TTL = 3600;

const PRODUCT_COLUMNS =
  "id,slug,sku,name_ka,subtitle_ka,description_ka,badge_ka," +
  "is_new,is_featured,video_url,features_ka," +
  // …and their English siblings (0036). Asked for in the same request rather
  // than in a second one: the rows are the same rows, and a second read would
  // double every catalogue query to show one language.
  "name_en,subtitle_en,description_en,features_en,badge_en,colour_en," +
  // the generated columns (0031), never the base ones: these already carry
  // „the hand decision, or the import" and the listing filter uses the same
  // two, so a moved product cannot appear in two places at once
  "effective_subcategory_slugs,effective_category_id,size," +
  // the colour NAME: 1,814 visible products have one and no curated swatch,
  // so without this three quarters of the shop cannot be filtered by colour
  "colour_ka," +
  // the hand-made size family (§ item 5); null on almost every product
  "variant_group,admin_image_url,admin_image_urls," +
  // what a person corrected by hand, laid over the above in `assemble` —
  // no importer writes this column, which is what makes a correction last
  "admin_overrides";

/** Only visible, active products are ever customer-facing. */
const VISIBLE = "is_visible=eq.true&is_active=eq.true";

/**
 * How many ids may go into one `in.(…)` filter.
 *
 * A uuid costs ~40 characters in the URL, so a few hundred is already a URL a
 * proxy may refuse — and a refused request returns null, which this assembler
 * would have quietly turned into "this product has no images". Past the
 * threshold the related tables are read in full instead: more rows, but cached
 * for an hour and shared by every page that needs them.
 */
const MAX_IDS_IN_FILTER = 120;

type Want = { attrs: boolean };

/**
 * Attaches images, colours, attributes and the category slug to product rows.
 *
 * A narrow read filters each related table to the products in hand, so a
 * request-time page costs a few small queries instead of reading every table in
 * full. `want.attrs` is false for listings: a card shows no specifications and
 * no dimensions, so that whole table stays on the server.
 */
async function assemble(
  rows: ProductRow[],
  narrow: boolean,
  want: Want = { attrs: true },
): Promise<Product[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const filtered = narrow && ids.length <= MAX_IDS_IN_FILTER;
  const only = filtered ? `&product_id=in.${inList(ids)}` : "";
  const read = filtered ? selectSome : selectAll;

  const [images, colors, attrs, cats, storageLinks, ownedImages, galleryPreferences] = await Promise.all([
    read<ImageRow>(
      `product_images?select=product_id,url,sort_order${only}&order=product_id,is_primary.desc,sort_order,id`,
      CATALOGUE_TTL,
    ),
    read<ColorRow>(
      `product_colors?select=product_id,name_ka,hex,sort_order${only}&order=product_id,sort_order,id`,
      CATALOGUE_TTL,
    ),
    want.attrs
      ? read<AttrRow>(
          `product_attributes?select=product_id,group_name,key_ka,value_ka,key_en,value_en,sort_order${only}` +
            "&order=product_id,group_name,sort_order,id",
          CATALOGUE_TTL,
        )
      : /**
         * 🔴 THE ONE ATTRIBUTE A LISTING CANNOT DO WITHOUT.
         *
         * `want.attrs` is false here because a card shows no specifications —
         * but the SIZE FILTER needs the published „ზომა" measurement, and 46
         * visible products carry their size there and nowhere else. Without
         * this read they sat in no chip at all, and the prerendered page (which
         * does load the attributes) disagreed with the API that answers every
         * filter click: „90x190 (17)" returning 3 cards.
         *
         * Measured 2026-12-03: 84 rows in all, against 9,318 dimension rows
         * and 12,658 attribute rows. This is a thousandth of the table
         * `want.attrs` exists to keep off a listing request, cached on the same
         * clock as everything else here.
         */
        read<AttrRow>(
          "product_attributes?select=product_id,group_name,key_ka,value_ka,key_en,value_en,sort_order" +
            `&group_name=eq.dimension&key_ka=eq.${encodeURIComponent("ზომა")}${only}` +
            "&order=product_id,id",
          CATALOGUE_TTL,
        ),
    selectAll<CategoryRow>("product_categories?select=id,slug,parent_id&order=id", CATALOGUE_TTL),
    // A complete paginated read even for narrow product selections.
    selectAll<StorageImageLink>(`product_image_storage_links?select=product_id,source_url,storage_path${only}&order=product_id,source_url`, CATALOGUE_TTL),
    selectAll<OwnedImage>(`product_owned_images?select=product_id,storage_path,position${only}&order=product_id,position,storage_path`, CATALOGUE_TTL),
    selectAll<GalleryPreference>(`product_gallery_preferences?select=product_id,ordered_paths,hidden_paths${only}&order=product_id`, CATALOGUE_TTL),
  ]);

  /**
   * Which language this render is in (0036).
   *
   * Asked once, here, because this function is the one merge point every
   * surface of the shop is built from — page, listing, search, card, admin.
   * Under `/admin` there is no `[lang]` segment and the answer is Georgian,
   * which is what the owner asked for.
   */
  const locale = await currentLocale();

  const catSlug = new Map((cats ?? []).map((c) => [c.id, c.slug]));

  const storedBy = storageImageIndex(storageLinks ?? []);
  const ownedBy = ownedImageIndex(ownedImages??[],process.env.NEXT_PUBLIC_SUPABASE_URL);
  const galleryBy=new Map((galleryPreferences??[]).map(p=>[p.product_id,p]));
  const imgBy = new Map<string, string[]>();
  for (const i of images ?? []) {
    const list = imgBy.get(i.product_id) ?? [];
    list.push(i.url);
    imgBy.set(i.product_id, list);
  }

  const colBy = new Map<string, ProductColor[]>();
  for (const c of colors ?? []) {
    const list = colBy.get(c.product_id) ?? [];
    list.push({ name: c.name_ka, hex: c.hex });
    colBy.set(c.product_id, list);
  }

  const dimBy = new Map<string, Dimensions>();
  const specBy = new Map<string, [string, string][]>();
  for (const a of attrs ?? []) {
    if (a.group_name === "spec") {
      const list = specBy.get(a.product_id) ?? [];
      list.push([
        localisedCatalogue(locale, a.key_ka, a.key_en), localisedCatalogue(locale, a.value_ka, a.value_en),
      ]);
      specBy.set(a.product_id, list);
    } else if (a.group_name === "dimension") {
      /**
       * A blank, or a zero standing in for „nobody measured this", is not a
       * measurement — 1,422 such rows are in the catalogue, and 492 visible
       * products were printing one.
       */
      if (isBlankMeasurement(a.value_ka)) continue;
      const where = dimensionSlot(a.key_ka);
      // a label that lies is shown nowhere; see lib/dimensions.ts
      if (where.kind === "mislabelled") continue;
      const d = dimBy.get(a.product_id) ?? {};
      if (where.kind === "slot") {
        const box = d as Record<string, string | undefined>;
        // first one wins: two keys that mean the same row must not silently
        // overwrite each other. No product carries both today, and if the ERP
        // ever sends one, the page keeps what it already had rather than
        // changing a published measurement without anybody asking.
        // the SLOT is decided by the Georgian key — that map is what knows
        // „სიგანე" is a width and that „Width mm" is mislabelled — while the
        // VALUE is shown in the reader's language
        if (!box[where.slot]) box[where.slot] = localisedCatalogue(locale, a.value_ka, a.value_en);
      } else {
        // anything the box has no dedicated row for is kept, in order, under
        // `extra` — the same place the old file put it
        d.extra = [...(d.extra ?? []), [
          localisedCatalogue(locale, a.key_ka, a.key_en), localisedCatalogue(locale, a.value_ka, a.value_en),
        ]];
      }
      dimBy.set(a.product_id, d);
    }
  }

  /**
   * The published „ზომა" per product, from whichever read supplied it.
   *
   * When the full attribute table was loaded it is already in `attrs`; when
   * only the slim read ran, `attrs` holds exactly those rows. Either way the
   * same two rejections apply as above — a blank is not a measurement, and a
   * mislabelled key is shown nowhere — so the filter can never offer a value
   * the product page refuses to print.
   */
  const sizeAttrBy = new Map<string, string>();
  for (const a of attrs ?? []) {
    if (isBlankMeasurement(a.value_ka)) continue;
    const where = dimensionSlot(a.key_ka);
    if (where.kind !== "slot" || where.slot !== "size") continue;
    if (!sizeAttrBy.has(a.product_id)) sizeAttrBy.set(a.product_id, a.value_ka);
  }

  return rows.map((raw) => {
    // THE ONE MERGE POINT. Every surface — page, listing, search, cards,
    // admin — is built from `assemble`, so a correction applied here cannot
    // show up on one screen and not another.
    const r = { ...raw, ...applyOverrides(raw, raw.admin_overrides) };
    // A configured variant size must not be hidden by a stale dimension attribute.
    const preferOwnSize = Boolean(r.variant_group?.trim() || cleanOverrideMap(raw.admin_overrides).size);
    const sizeName = resolveSizeName(sizeAttrBy.get(r.id), r.size, preferOwnSize);
    const dimensions = withSize(dimBy.get(r.id) ?? {}, r.size);
    const effectiveDimensions = preferOwnSize && r.size?.trim()
      ? { ...dimensions, size: localisedCatalogue(locale, r.size.trim(), null) }
      : dimensions;
    return {
    id: r.slug,                       // the URL segment; never regenerated
    sku: r.sku,
    name: localisedCatalogue(locale, r.name_ka, r.name_en),
    subtitle: localisedCatalogue(locale, r.subtitle_ka, r.subtitle_en) ?? "",
    features: localisedCatalogueList(locale, r.features_ka ?? [], r.features_en),
    description: localisedCatalogue(locale, r.description_ka, r.description_en) ?? "",
    price: 0,                         // see the note at the top of this file
    oldPrice: null,
    badge: localisedCatalogue(locale, r.badge_ka, r.badge_en) ?? "",
    isNew: r.is_new,
    isFeatured: r.is_featured,
    /**
     * A hand-set photograph goes FIRST and does not remove the others.
     *
     * First, because every surface that shows one picture shows `images[0]`.
     * Not instead, because `product_images` is the only record of what the
     * brand published, and an owner replacing the main shot is not saying the
     * rest are wrong — they are still the gallery on the product page.
     */
    images: applyGalleryPreference(appendOwnedImages(resolveProductImages(
      withAdminImages(photoList(r.admin_image_urls, r.admin_image_url), imgBy.get(r.id) ?? []),
      storedBy.get(r.id), process.env.NEXT_PUBLIC_SUPABASE_URL,
    ),ownedBy.get(r.id)),galleryBy.get(r.id),process.env.NEXT_PUBLIC_SUPABASE_URL),
    video: r.video_url,
    /**
     * A curated swatch wins; otherwise the product's own colour name becomes
     * one. `product_colors` has rows for 600 of 3,204 visible products while
     * 1,814 more carry `colour_ka`, and a name nothing can draw honestly
     * („მრავალფერი", „გამჭვირვალე") still yields no swatch at all.
     */
    /**
     * The swatch words, now in the reader's language too (2026-11-20). This
     * was the last field deliberately left Georgian: the colour FILTER groups
     * by these very words, so translating them without teaching
     * `colour-names.ts` English would have emptied the filter on /en. It
     * understands both now, from one generated map.
     */
    colors: (colBy.get(r.id) ?? colourFromName(r.colour_ka))
      .map((c) => ({ ...c, name: localisedCatalogue(locale, c.name, null) })),
    // the product's own colour word, which is what the variant picker walks
    colourName: localisedCatalogue(locale, r.colour_ka, r.colour_en),
    /**
     * The ERP's size, shown in the box that already has a row for it.
     *
     * Configured variant sizes and manual corrections win; otherwise the
     * published measurement takes precedence over the row label.
     */
    dimensions: effectiveDimensions,
    specs: specBy.get(r.id) ?? [],
    category: r.effective_category_id ? catSlug.get(r.effective_category_id) ?? "" : "",
    subcategories: r.effective_subcategory_slugs ?? [],
    variantGroup: r.variant_group ?? null,
    // resolved the same way the product page resolves the size it prints, so
    // a chip and the page it opens can never disagree
    sizeName,
    };
  });
}

/** Puts the ERP's size in the dimension box, without displacing a real one. */
function withSize(dimensions: Dimensions, size: string | null | undefined): Dimensions {
  const value = (size ?? "").trim();
  if (!value || dimensions.size) return dimensions;
  return { ...dimensions, size: value };
}

/**
 * The last full catalogue this process loaded, and when.
 *
 * A build renders thousands of pages in one process: `generateStaticParams`
 * loads the catalogue once and every page then answers from this memo, instead
 * of issuing its own queries and hammering the database into rate-limiting us —
 * which is exactly what happened the first time the narrow readers went in.
 *
 * At request time nothing populates it, so the readers below go narrow, which
 * is what a single page render should cost.
 */
let memo: { at: number; items: Product[] } | null = null;

function memoised(): Product[] | null {
  if (!memo) return null;
  if (Date.now() - memo.at > CATALOGUE_TTL * 1000) {
    memo = null;
    return null;
  }
  return memo.items;
}

/** Narrow reads this process has done since it last held a full catalogue. */
let narrowReads = 0;

/**
 * How many narrow reads make a full load the cheaper option.
 *
 * A build renders thousands of pages per worker process; a request serves one.
 * Rather than guess which one we are in from an environment variable, count:
 * past this many narrow reads the process is plainly doing bulk work, so it
 * loads the catalogue once and answers from memory for the rest of the TTL.
 * A long-lived instance that happens to serve many products gets the same
 * benefit.
 */
const BULK_AFTER = 25;

async function bulk(): Promise<Product[] | null> {
  const have = memoised();
  if (have) return have;
  narrowReads += 1;
  if (narrowReads < BULK_AFTER) return null;
  const all = await getCatalogue();
  return all.length > 0 ? all : null;
}

/**
 * The whole catalogue.
 *
 * BUILD-TIME USE ONLY in customer-facing code: it reads every product and
 * every related row, which is right when one process renders thousands of
 * pages and wrong on a request-time path. `generateStaticParams`, the sitemap
 * and the admin screens are the legitimate callers; everything else takes one
 * of the narrow readers below.
 */
export const getCatalogue = cache(async (): Promise<Product[]> => {
  const rows = await selectAll<ProductRow>(
    `products?select=${PRODUCT_COLUMNS}&${VISIBLE}&order=sku,id`,
    CATALOGUE_TTL,
  );
  if (!rows) return [];
  const items = await assemble(rows, false);
  if (items.length > 0) {
    memo = { at: Date.now(), items };
    narrowReads = 0;
  }
  return items;
});

/**
 * The products a page gains from the panel's „დამატებითი კატეგორიები" (0039).
 *
 * Read in full and cached: the whole table is 368 rows written by hand, so
 * filtering it per page in the database would cost a request to save nothing.
 * `null` — a view that is not there yet, or a database that cannot be reached —
 * means „no extra memberships", which is how every listing behaved before this
 * existed; the failure itself is already in the server log (lib/supabase.ts).
 * honest-read-ok: the home membership below is a separate read, so a listing
 * is never silently emptied by this one.
 */
async function extraListings(): Promise<ExtraListingRow[]> {
  const rows = await selectAll<ExtraListingRow>(
    /**
     * The order ends in a unique column because `selectAll` pages, and this
     * view is already past one page: `product_slug,category_slug` has ties — a
     * subcategory membership produces the parent page AND its own under the
     * same two values — and offset paging over ties duplicates rows into one
     * page and loses them from the other. The three columns together are the
     * view's own `union`, so they are unique by construction.
     */
    "v_product_extra_listings?select=product_slug,category_slug,subcategory_slug" +
      "&order=product_slug,category_slug,subcategory_slug",
    CATALOGUE_TTL,
  );
  return rows ?? [];
}

/** Products for one category / subcategory, newest listing path. */
export async function getProductsIn(category?: string, sub?: string): Promise<Product[]> {
  /**
   * The hand-added memberships for THIS page, before either read.
   *
   * 🔴 BOTH PATHS BELOW NEED THEM. The memoised path used to be the whole
   * answer for a build, and the narrow path the whole answer for a request —
   * so an extra category added in the panel had to appear in both or it would
   * show up on the shop only until the next deploy, or only after it.
   */
  const extra = extraMembers(category ? await extraListings() : null, category, sub);

  const have = await bulk();
  if (have) {
    return have.filter((p) => isHomeMember(p, category, sub) || extra.has(p.id));
  }
  const parts = [`products?select=${PRODUCT_COLUMNS}`, VISIBLE, "order=sku,id"];
  if (category) {
    const cats = await selectAll<CategoryRow>("product_categories?select=id,slug,parent_id&order=id", CATALOGUE_TTL);
    const hit = (cats ?? []).find((c) => c.slug === category);
    if (!hit) return [];
    // the generated column (0031), so a product moved by hand leaves its old
    // category's listing in the same moment it joins the new one
    parts.push(`effective_category_id=eq.${hit.id}`);
  }
  // `cs.` on a text[] takes a Postgres array literal in braces, not an `in.()` list
  if (sub) parts.push(`effective_subcategory_slugs=cs.{${encodeURIComponent(sub)}}`);
  const rows = await selectAll<ProductRow>(parts.join("&"), CATALOGUE_TTL);
  if (!rows) return [];
  /**
   * …and the products this page holds only by hand, read by id.
   *
   * A second query rather than one cleverer filter: „its home is this
   * category OR somebody put it here" is an OR across two tables, and the
   * alternatives — an embedded inner join, or a denormalised array kept in
   * step by a trigger — would either drop the home products or give the same
   * fact two owners. Chunked, because `slug=in.(…)` is a URL and a slug costs
   * ~40 characters of it; see MAX_IDS_IN_FILTER.
   *
   * By SLUG and not by uuid, so that this path and the memoised one above
   * compare the very same strings: `extra` holds what the view calls
   * `product_slug`, which is what `Product.id` is.
   */
  const already = new Set(rows.map((r) => r.slug));
  const want = [...extra].filter((slug) => !already.has(slug));
  const found: ProductRow[] = [];
  for (let i = 0; i < want.length; i += MAX_IDS_IN_FILTER) {
    const page = await selectSome<ProductRow>(
      `products?select=${PRODUCT_COLUMNS}&${VISIBLE}&order=sku,id` +
        `&slug=in.${inList(want.slice(i, i + MAX_IDS_IN_FILTER))}`,
      CATALOGUE_TTL,
    );
    if (page) found.push(...page);
  }
  // a listing draws cards; specifications and dimensions belong to the product
  // page and are not read here
  return assemble(mergeListingRows(rows, found), Boolean(category), { attrs: false });
}

/** Products by URL slug, in the order asked for. */
export async function getProductsBySlugs(slugs: string[]): Promise<Product[]> {
  if (slugs.length === 0) return [];
  const have = await bulk();
  if (have) {
    const want = new Set(slugs);
    return have.filter((p) => want.has(p.id));
  }
  const rows = await selectSome<ProductRow>(
    `products?select=${PRODUCT_COLUMNS}&${VISIBLE}&slug=in.${inList(slugs)}&limit=${slugs.length}`,
    CATALOGUE_TTL,
  );
  if (!rows) return [];
  const byId = await assemble(rows, true);
  const order = new Map(slugs.map((s, i) => [s, i]));
  return byId.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/** Products by SKU — the key the price list and the stock file speak. */
export async function getProductsBySkus(skus: string[], limit = 48): Promise<Product[]> {
  if (skus.length === 0) return [];
  const take = skus.slice(0, limit);
  const have = await bulk();
  if (have) {
    const want = new Set(take);
    return have.filter((p) => want.has(p.sku));
  }
  const rows = await selectSome<ProductRow>(
    `products?select=${PRODUCT_COLUMNS}&${VISIBLE}&sku=in.${inList(take)}&limit=${take.length}`,
    CATALOGUE_TTL,
  );
  if (!rows) return [];
  return assemble(rows, true);
}

/** A flagged slice of the catalogue, for the homepage rails. */
export async function getFlagged(flag: "is_featured" | "is_new", limit = 12): Promise<Product[]> {
  const have = await bulk();
  if (have) {
    const on = flag === "is_featured" ? (p: Product) => p.isFeatured : (p: Product) => p.isNew;
    return have.filter(on).slice(0, limit);
  }
  const rows = await selectSome<ProductRow>(
    `products?select=${PRODUCT_COLUMNS}&${VISIBLE}&${flag}=eq.true&order=sku,id&limit=${limit}`,
    CATALOGUE_TTL,
  );
  if (!rows) return [];
  return assemble(rows, true);
}

/**
 * Search candidates from the database.
 *
 * The first term is matched in SQL across name, SKU and subtitle; the caller
 * then scores and filters the candidates with the same `searchProducts()` the
 * listing uses, so ranking does not change. Matching every field of every
 * product would mean loading the whole catalogue on a request path, which is
 * precisely what must not happen here.
 */
export async function searchCandidates(query: string, limit = 200): Promise<Product[]> {
  // PostgREST's `or=(…)` is a comma-separated list in parentheses, so a term
  // carrying those characters would change the query's meaning: strip them.
  const have = await bulk();
  if (have) return have;
  const term = query.trim().split(/\s+/)[0]?.replace(/[(),*"\\]/g, "") ?? "";
  if (term.length < 2) return [];
  const like = encodeURIComponent(`*${term}*`);
  const rows = await selectSome<ProductRow>(
    `products?select=${PRODUCT_COLUMNS}&${VISIBLE}` +
      `&or=(name_ka.ilike.${like},sku.ilike.${like},subtitle_ka.ilike.${like})` +
      `&order=sku,id&limit=${limit}`,
    CATALOGUE_TTL,
  );
  if (!rows) return [];
  return assemble(rows, true);
}

/**
 * Every product of one house brand (§ search).
 *
 * `brand` is a column on `products` that the storefront never reads: it is
 * not in `PRODUCT_COLUMNS`, not on `Product`, and therefore not in any
 * listing payload. It can still be FILTERED on, which is all a brand search
 * needs — the question "which products are Enza Home" is answered in SQL and
 * the answer travels as ordinary products.
 *
 * Ordered by SKU rather than scored: every row matches the brand equally, so
 * there is nothing to rank and an invented ranking would only pretend.
 */
export async function searchByBrand(term: string, limit = 60): Promise<Product[]> {
  const clean = term.replace(/[(),*"\\]/g, "").trim();
  if (clean.length < 3) return [];
  // no `bulk()` shortcut: the memo holds assembled products, which carry no
  // brand at all, so this one always asks the database — a single narrow query
  const rows = await selectSome<ProductRow>(
    `products?select=${PRODUCT_COLUMNS}&${VISIBLE}` +
      `&brand=ilike.${encodeURIComponent(`*${clean}*`)}&order=sku,id&limit=${limit}`,
    CATALOGUE_TTL,
  );
  if (!rows) return [];
  return assemble(rows, true);
}

/**
 * Search, with the Latin spelling a Georgian visitor actually types (§ search).
 *
 * The catalogue is Georgian and the match is ILIKE, so „დივანი" finds six
 * products and `divani` finds nothing. This tries what was typed first — it is
 * always right for a SKU, a brand or an English product name — and only when
 * that finds NOTHING does it try the Georgian spellings, most likely first,
 * stopping at the first that returns something.
 *
 * The resolved query comes back with the products because the scorer needs the
 * same words: ranking Georgian products by a Latin term scores every one of
 * them -1, which is how a fallback that fetched the right rows could still
 * show an empty page.
 *
 * Capped at three attempts: in every case measured the correct spelling was
 * the first or the second, and each attempt is a query on a request path.
 */
export async function searchResolved(
  query: string,
  limit = 60,
): Promise<{ query: string; products: Product[] }> {
  const typed = searchProducts(await searchCandidates(query), query, limit);
  if (typed.length > 0) return { query, products: typed };

  /**
   * Two kinds of second guess, asked together.
   *
   * ALIASES come first in the ranking because they are knowledge, not
   * guesswork: „ტახტი" means a couch and this catalogue calls them „დივანი",
   * which is a fact counted against the live data. Transliteration is a
   * guess at what Latin letters were meant to spell, so it answers second.
   */
  const rewritten = aliasQueries(query);
  const spellings = georgianSpellings(query, 3);
  const candidates = [...rewritten, ...spellings];

  // ASKED FOR AT ONCE, not one after another. Tried in turn, three spellings
  // cost three round trips to a database in another region, and a suggestion
  // box that answers in 3.5 s is worse than one that answers "nothing" in
  // 0.5 s — measured on the live site the day this was written. Concurrent,
  // the whole fallback costs about one query, and the FIRST spelling that
  // found something still wins, so the order below is still the ranking.
  // `candidates` may be empty — a Georgian word has nothing to transliterate
  // and may have no alias — and the brand check below still has to run. It
  // used to return here, which is exactly why „ენზა" found nothing while
  // „ENZA" worked.
  const attempts = await Promise.all(
    candidates.map(async (spelling) => ({
      spelling,
      products: searchProducts(await searchCandidates(spelling), spelling, limit),
    })),
  );
  for (const attempt of attempts) {
    if (attempt.products.length > 0) {
      return { query: attempt.spelling, products: attempt.products };
    }
  }

  /**
   * Last: is the customer asking for the brand rather than for a product?
   *
   * „ENZA" on enza's own site used to answer "nothing found", which is both
   * wrong and discouraging. Tried last, and only when the whole query is the
   * brand, so it can never swallow a real product question.
   */
  const brand = brandTermFor(query);
  if (brand) {
    const products = await searchByBrand(brand.term, limit);
    if (products.length > 0) return { query: brand.label, products };
  }
  return { query, products: [] };
}

/** One product by its URL slug. */
export async function getProductBySlug(slug: string): Promise<Product | undefined> {
  return (await getProductsBySlugs([slug]))[0];
}

/**
 * The same product in its other sizes (§ item 5).
 *
 * A size is a separate product in this catalogue — „მატრასი 070x120" and
 * „მატრასი 060x120" are two rows with their own SKUs, prices and stock — so
 * the selector on a product page has to move between products, and this is
 * the read that finds the ones a person grouped together.
 *
 * Returns [] for the overwhelming majority of products, which have no group:
 * the page then renders exactly as it did before item 5 existed.
 *
 * Takes the product rather than a slug so a build pays nothing for it: the
 * group is already on the row, and `bulk()`'s memo answers the whole thing
 * without a request. Only a single page render at request time goes narrow.
 */
export async function getSizeSiblings(
  product: Product,
): Promise<VariantFacts[]> {
  const group = (product.variantGroup ?? "").trim();
  if (!group) return [];

  // the colour travels with the size now: the product page offers both axes
  // (owner's request, 2026-11-14) and both must be read the same way the
  // listing reads them, or a member is a card in one place and an option in
  // the other
  const mine = variantFactsOf;

  const have = await bulk();
  if (have) return have.filter((p) => p.variantGroup === group).map(mine);

  const rows = await selectSome<ProductRow>(
    `products?select=${PRODUCT_COLUMNS}&${VISIBLE}` +
      `&variant_group=eq.${encodeURIComponent(group)}&order=sku,id&limit=${SIBLING_LIMIT}`,
    CATALOGUE_TTL,
  );
  if (!rows) return [];
  // through `assemble` rather than read raw, so the size offered is the one
  // the product page itself shows: a published „ზომა" attribute first, then
  // the ERP's label, and a hand correction over both
  return (await assemble(rows, true)).map(mine);
}

/**
 * How many products one size family may hold.
 *
 * A guard on a hand-typed key: a typo that reuses a common word would
 * otherwise turn a product page into a list of hundreds of "sizes".
 */
const SIBLING_LIMIT = 40;

/** How many images a card can show; the rest never leave the server. */
const CARD_IMAGES = 4;

/**
 * Narrows products to what a listing or a rail draws.
 *
 * Listings are interactive on the client, so whatever they are given is
 * serialised into the page for every visitor. Descriptions, specs and
 * dimensions belong to the product page alone, and the gallery beyond the
 * fourth image belongs to the gallery — none of it is sent here.
 */
export function forListing(items: Product[]): CardProduct[] {
  // price and oldPrice are dropped, not merely unused: see CardProduct
  return items.map(({
    description, specs, dimensions, price, oldPrice, variantGroup, ...rest
  }) => ({
    ...rest,
    images: rest.images.slice(0, CARD_IMAGES),
  }));
}

/**
 * Menu and sidebar counts, straight from the database.
 *
 * Five numbers used to cost a full catalogue load on every single page render.
 * `v_category_counts` (migration 0005) aggregates them in SQL under the same
 * RLS, so this is one small request.
 */
export async function getCategoryCounts(): Promise<CatalogueCounts> {
  const rows = await selectSome<CountRow>(
    "v_category_counts?select=category_slug,subcategory_slug,n&limit=500", CATALOGUE_TTL);
  const counts: CatalogueCounts = { category: {}, sub: {}, total: 0 };
  for (const r of rows ?? []) {
    if (r.category_slug === null) counts.total = r.n;
    else if (r.subcategory_slug === null) counts.category[r.category_slug] = r.n;
    else counts.sub[`${r.category_slug}/${r.subcategory_slug}`] = r.n;
  }
  return counts;
}
