import Link from "next/link";
import { AdminPageHeader, AdminStatus, AdminIcon, AdminCard, AdminAlert } from "@/components/admin/ui/primitives";
import { AdminTabs } from "@/components/admin/ui/interactive";
import { ProductThumbnail } from "@/components/admin/ui/ProductThumbnail";
import { finderParams, parseFinderFilter } from "@/lib/product-finder";
import { notFound } from "next/navigation";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { identity } from "@/lib/staff-admin";
import { productForEdit } from "@/lib/products-admin";
import { OVERRIDABLE_FIELDS } from "@/lib/overrides";
import { ProductErpMapping } from "@/components/admin/ProductErpMapping";
import { ProductIdentityEditor } from "@/components/admin/ProductIdentityEditor";
import { ProductEditor, type FieldState } from "@/components/admin/ProductEditor";
import { ProductExtras } from "@/components/admin/ProductExtras";
import { ProductSizeGroup } from "@/components/admin/ProductSizeGroup";
import { ProductStorageGallery } from "@/components/admin/ProductStorageGallery";
import { ProductPhoto } from "@/components/admin/ProductPhoto";
import { ProductVisibility } from "@/components/admin/ProductVisibility";
import { ProductEnglish, type EnglishState } from "@/components/admin/ProductEnglish";
import { ENGLISH_FIELDS, GEORGIAN_TWIN } from "@/lib/english";
import { photoList } from "@/lib/product-photos";
import { formatDateTime } from "@/lib/format";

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
  params, searchParams,
}: {
  params: Promise<{ sku: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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

  const backParams = new URLSearchParams();
  for (const [k,v] of Object.entries(await searchParams)) {
    if (typeof v === "string") backParams.append(k,v);
    else if (Array.isArray(v)) v.forEach(x=>backParams.append(k,x));
  }
  const back = "/admin/products" + finderParams(parseFinderFilter(backParams));
  const photos = photoList(edit.product.admin_image_urls, edit.product.admin_image_url);
  return (
    <div className="ad-page">
      <Link href={back} className="ad-back"><AdminIcon name="left"/> პროდუქტების სიაში დაბრუნება</Link>
      <AdminCard>
        <div className="flex flex-wrap items-center gap-4">
          <ProductThumbnail src={edit.effectiveGallery[0] ?? null} large/>
          <div className="min-w-0 flex-1">
            <AdminPageHeader title={edit.overrides.name_ka?.value ?? edit.product.name_ka ?? edit.product.barcode ?? "პროდუქტი"}
              description={<>შტრიხკოდი: {edit.product.barcode ?? "მიუნიჭებელი"} · არტიკული: {edit.product.artic ?? "—"} · დაჯგუფების კოდი: {edit.product.grouping_code ?? "—"} <span className="ml-2"><AdminStatus tone={edit.product.is_visible && edit.product.is_active ? "success" : "neutral"}>{!edit.product.is_active ? "არააქტიური" : edit.product.is_visible ? "ხილული" : "დამალული"}</AdminStatus></span></>}
              actions={<Link href={`/p/${edit.product.slug}`} className="ad-button ad-button-secondary" target="_blank" rel="noreferrer">საიტზე ნახვა ↗</Link>}/>
            <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-[12px]">
              <div><dt className="ad-hint">დამატების თარიღი</dt><dd className="font-medium tabular-nums">{formatDateTime(edit.product.created_at)}</dd></div>
              <div><dt className="ad-hint">განახლების თარიღი</dt><dd className="font-medium tabular-nums">{formatDateTime(edit.product.updated_at)}</dd></div>
            </dl>
          </div>
        </div>
      </AdminCard>
      {edit.product.variant_group&&<AdminCard><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="ad-card-title">პროდუქტის ვარიანტები ({edit.members.length})</h2>{can(who.role,"catalogue.import")&&<Link className="ad-button ad-button-secondary" href={`/admin/products?view=new&from=${encodeURIComponent(edit.product.sku)}`}>+ ვარიანტის დამატება</Link>}</div><div className="mt-3 flex flex-wrap gap-2">{edit.members.map(m=><Link key={m.sku} href={`/admin/products/${encodeURIComponent(m.sku)}`} aria-current={m.sku===edit.product.sku?"page":undefined} className={`ad-button ${m.sku===edit.product.sku?"ad-button-primary":"ad-button-secondary"}`}>{m.size??"—"} · {m.barcode??m.sku}{!m.visible?" (დამალული)":""}</Link>)}</div></AdminCard>}
      {edit.drift.length > 0 && <AdminAlert tone="warning">{edit.drift.length} ველი იმპორტში შეიცვალა. ხელით შესწორებული მნიშვნელობები კვლავ ძალაშია.</AdminAlert>}
      {edit.extrasError && <ReadFailure what="ფერები, კატეგორიები და დამატებითი მონაცემები" error={edit.extrasError}/>}
      <AdminCard>
        <AdminTabs tabs={[
          {id:"info",label:"ძირითადი ინფორმაცია",content:<div className="grid gap-4"><details className="border border-line p-3"><summary className="cursor-pointer font-medium">პროდუქტის კოდები</summary><ProductIdentityEditor key={edit.product.id} productId={edit.product.id} initial={{barcode:edit.product.barcode,artic:edit.product.artic,grouping_code:edit.product.grouping_code}}/></details><ProductVisibility sku={edit.product.sku} isVisible={edit.product.is_visible} isActive={edit.product.is_active}/><ProductEditor key={edit.product.id} sku={edit.product.sku} fields={fields} updatedAt={edit.product.updated_at}/></div>},
          {id:"photos",label:"ფოტოები",content:<div className="space-y-4"><ProductStorageGallery key={edit.product.id} productId={edit.product.id} origin={process.env.NEXT_PUBLIC_SUPABASE_URL} effectiveGallery={edit.effectiveGallery}/><details className="border border-line p-3"><summary className="cursor-pointer text-[13px] font-medium">ძველი გალერეა / გარე ბმულები (წყაროები)</summary><ProductPhoto sku={edit.product.sku} adminUrls={photos} cataloguePreviews={edit.cataloguePreviews} adminPreviews={edit.adminPreviews} imageLinksError={edit.imageLinksError}/></details></div>},
          {id:"categories",label:"კატეგორიები და ფერები",content:<ProductExtras sku={edit.product.sku} colours={edit.colours} categories={edit.categories} extra={edit.extra} homeCategoryId={edit.product.admin_category_id ?? edit.product.category_id} importCategoryId={edit.product.category_id} subSlugs={edit.product.admin_subcategory_slugs ?? edit.product.subcategory_slugs ?? []} movedByHand={edit.product.admin_category_id !== null}/>},
          {id:"sizes",label:"ვარიანტები",content:<ProductSizeGroup key={edit.product.id} sku={edit.product.sku} group={edit.product.variant_group} size={edit.overrides.size?.value ?? edit.product.size ?? null} members={edit.members}/>},
          {id:"erp",label:"შემადგენლობა",content:<ProductErpMapping key={edit.product.sku} sku={edit.product.sku} barcode={edit.product.barcode} artic={edit.product.artic} groupingCode={edit.product.grouping_code}/>},
          {id:"english",label:"თარგმანი",content:<ProductEnglish sku={edit.product.sku} slug={edit.product.slug} fields={english}/>},
        ]}/>
      </AdminCard>
    </div>
  );
}
