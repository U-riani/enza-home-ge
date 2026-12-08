import Link from "next/link";
import { notFound } from "next/navigation";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { identity } from "@/lib/staff-admin";
import { productForEdit } from "@/lib/products-admin";
import { OVERRIDABLE_FIELDS } from "@/lib/overrides";
import { ProductEditor, type FieldState } from "@/components/admin/ProductEditor";
import { ProductExtras } from "@/components/admin/ProductExtras";
import { ProductSizeGroup } from "@/components/admin/ProductSizeGroup";
import { ProductPhoto } from "@/components/admin/ProductPhoto";
import { ProductVisibility } from "@/components/admin/ProductVisibility";
import { ProductEnglish, type EnglishState } from "@/components/admin/ProductEnglish";
import { ENGLISH_FIELDS, GEORGIAN_TWIN } from "@/lib/english";
import { photoList } from "@/lib/product-photos";

export const dynamic = "force-dynamic";

/**
 * One product, side by side (owner's item 2).
 *
 * Left: what the ERP and the spreadsheet wrote. Right: what a person decided
 * instead. Showing both is the point — with only the final value nobody could
 * tell a deliberate correction from a stale import, which is the black box
 * the owner asked not to have.
 */
export default async function AdminProduct({
  params,
}: {
  params: Promise<{ sku: string }>;
}) {
  const who = await identity();
  if (!can(who.role, "catalogue.edit")) return <NoPermission />;

  const { sku } = await params;
  /**
   * „ვერ მოიძებნა" and „ვერ წაიკითხა" are different answers: a 404 on a read
   * failure sends the admin looking for a product that is sitting right there.
   */
  const { value: edit, error } = await read(productForEdit(decodeURIComponent(sku)), null);
  if (error) {
    return (
      <div className="space-y-4">
        <ReadFailure what="პროდუქტი" error={error} />
      </div>
    );
  }
  if (!edit) notFound();

  const base = edit.product as Record<string, unknown>;
  const fields: FieldState[] = OVERRIDABLE_FIELDS.map((field) => {
    const drift = edit.drift.find((d) => d.field === field);
    return {
      field,
      base: typeof base[field] === "string" ? (base[field] as string) : null,
      override: edit.overrides[field]?.value ?? null,
      drift: drift ? { was: drift.was, now: drift.now } : null,
    };
  });

  /**
   * The English boxes, each beside the Georgian it translates.
   *
   * The Georgian shown is what the SHOP shows — a hand correction wins over
   * the import, exactly as `assemble` resolves it — so a translator is never
   * handed the stale spreadsheet value to work from.
   */
  const english: EnglishState[] = ENGLISH_FIELDS.map((field) => {
    const twin = GEORGIAN_TWIN[field];
    const imported = typeof base[twin] === "string" ? (base[twin] as string) : null;
    return {
      field,
      georgian: edit.overrides[twin]?.value ?? imported,
      english: (base[field] as string | null) ?? null,
    };
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-light text-black/55">
          <Link href="/admin/products" className="underline">პროდუქტის შესწორება</Link>
          {" · "}
          <Link href={`/p/${edit.product.slug}`} className="underline" target="_blank">
            საიტზე ნახვა
          </Link>
        </p>
        <h1 className="mt-1 text-[20px] font-semibold">{edit.product.name_ka}</h1>
        <p className="mt-1 text-[13px] font-light text-black/60">
          {edit.product.sku}
          {!edit.product.is_visible && " · დამალული"}
          {!edit.product.is_active && " · არააქტიური"}
          {edit.drift.length > 0 && (
            <span className="ml-2 text-[#7a5a12]">
              ⚠︎ {edit.drift.length} ველი იმპორტში შეიცვალა
            </span>
          )}
        </p>
      </div>

      {edit.extrasError && (
        <ReadFailure what="ფერები და კატეგორიები" error={edit.extrasError} />
      )}

      <ProductVisibility
        sku={edit.product.sku}
        isVisible={edit.product.is_visible}
        isActive={edit.product.is_active}
      />

      <ProductEditor sku={edit.product.sku} fields={fields} />

      <ProductEnglish
        sku={edit.product.sku}
        slug={edit.product.slug}
        fields={english}
      />

      <ProductSizeGroup
        sku={edit.product.sku}
        group={edit.product.variant_group}
        size={edit.overrides.size?.value ?? edit.product.size ?? null}
        members={edit.members}
      />

      <ProductPhoto
        sku={edit.product.sku}
        adminUrls={photoList(edit.product.admin_image_urls, edit.product.admin_image_url)}
        catalogueUrl={edit.catalogueImage}
      />

      <ProductExtras
        sku={edit.product.sku}
        colours={edit.colours}
        categories={edit.categories}
        extra={edit.extra}
        // what the site shows: the hand decision when there is one
        homeCategoryId={edit.product.admin_category_id ?? edit.product.category_id}
        importCategoryId={edit.product.category_id}
        subSlugs={edit.product.admin_subcategory_slugs ?? edit.product.subcategory_slugs ?? []}
        movedByHand={edit.product.admin_category_id !== null}
      />
    </div>
  );
}
