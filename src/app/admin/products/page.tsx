import { ErpBarcodeCheck } from "@/components/admin/ErpBarcodeCheck";
import { ProductWorkspaceNav } from "@/components/admin/ProductWorkspaceNav";
import { ProductMasterImport } from "@/components/admin/ProductMasterImport";
import { TemplateDownload } from "@/components/admin/TemplateDownload";
import { ProductImportHistory } from "@/components/admin/ProductImportHistory";
import { selectAdmin } from "@/lib/admin-db";
import { AdminPageHeader, AdminEmpty, AdminPagination, AdminStats, AdminTable, AdminStatus, AdminIcon } from "@/components/admin/ui/primitives";
import { ProductThumbnail } from "@/components/admin/ui/ProductThumbnail";
import { ExportButton } from "@/components/admin/ExportButton";
import Link from "next/link";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { identity } from "@/lib/staff-admin";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { finderCatalogue, finderCovers, productForEdit, type FinderData } from "@/lib/products-admin";
import {
  applyFinderFilter, finderFacets, finderFamilies, FINDER_PER_PAGE, finderPages, finderParams,
  parseFinderFilter, sortFinderRows,
} from "@/lib/product-finder";
import { ProductFilters } from "@/components/admin/ProductFilters";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * Finding the product to correct (owner's item 2, reworked on their request
 * 2026-11-13).
 *
 * IT USED TO BE A SEARCH BOX AND NOTHING ELSE, with a comment explaining that
 * „a list of 4,355 is not a screen anybody uses". The owner's answer was that
 * they do not always know what to type: they want to pick a category, tick a
 * colour and look at what is there, the way the live site lets a customer. So
 * the whole catalogue is on screen now, filtered by the panel above it and
 * paged sixty at a time — the total always says how many there really are.
 *
 * The search box is unchanged in what it accepts (SKU or name) and now also
 * reads the description, because it is the same text filter as 4.1.
 *
 * The editing form behind each row is untouched: `/admin/products/[sku]`.
 */
export default async function AdminProducts({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const who = await identity();
  if (!can(who.role, "catalogue.edit")) return <NoPermission />;

  if (!ADMIN_DB_READY) {
    return (
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">წაკითხვა არ არის კონფიგურირებული.</p>
        <p className="mt-2 text-black/70">
          დაამატეთ <code className="bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> Vercel-ში.
        </p>
      </div>
    );
  }

  // the filter is read from the URL, so a filtered list can be reloaded,
  // bookmarked and sent to somebody else
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.append(key, value);
    else if (Array.isArray(value)) for (const v of value) params.append(key, v);
  }
  const filter = parseFinderFilter(params);
  const canImport=can(who.role,"catalogue.import");
  const view=params.get("view");
  const local=["http://127.0.0.1:54321","http://localhost:54321"].includes(process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"")??"");
  if(view==="new"||view==="import"||view==="history"){
    if(!canImport)return <NoPermission/>;
    const from=params.get("from");
    const categoryRead=view==="new"?await read(selectAdmin<{slug:string;label_ka:string}[]>("product_categories?select=slug,label_ka&parent_id=is.null&order=sort_order,label_ka"),[]):null;
    const source=view==="new"&&from?await read(productForEdit(from),null):null;
    const p=source?.value;
    const seed=p&&p.product.variant_group?{name:p.overrides.name_ka?.value??p.product.name_ka??"",nameEn:p.product.name_en??"",description:p.overrides.description_ka?.value??p.product.description_ka??"",category:p.categories.find(c=>c.id===(p.product.admin_category_id??p.product.category_id))?.slug,variantGroup:p.product.variant_group}:undefined;
    return <div className="ad-page"><AdminPageHeader title="პროდუქტები"/><ProductWorkspaceNav view={view} canImport={canImport}/>
      {view==="history"?<ProductImportHistory/>:!local?<div className="ad-alert ad-alert-warning">ახალი პროდუქტის დამატება და იმპორტი ამ ეტაპზე მხოლოდ ლოკალურ გარემოშია დაშვებული.</div>:view==="new"?(categoryRead?.error?<ReadFailure what="კატეგორიები" error={categoryRead.error}/>:source?.error?<ReadFailure what="პროდუქტის ოჯახი" error={source.error}/>:from&&!seed?<div className="ad-alert ad-alert-warning">არსებული ვარიანტის ჯგუფი ვერ მოიძებნა. ჯერ მიუთითეთ ჯგუფი პროდუქტის რედაქტორში.</div>:<ProductMasterImport key={from??"new"} manual categories={(categoryRead?.value??[]).map(c=>({slug:c.slug,label:c.label_ka}))} seed={seed}/>):<div className="grid gap-4"><TemplateDownload kind="product-master" modern/><ErpBarcodeCheck/><ProductMasterImport/></div>}
    </div>;
  }

  /**
   * 🔴 A failed read must not look like an empty catalogue.
   *
   * `read()` reports the database's own message above the list instead of
   * drawing „ვერაფერი მოიძებნა" over a shop with 4,355 products — the same
   * mistake the orders screen was fixed for.
   */
  const EMPTY: FinderData = {
    rows: [], categories: new Map(), subs: new Map(),
    coloursError: null, textError: null,
  };
  const { value: data, error } = await read(finderCatalogue(filter.q), EMPTY);

  const found = applyFinderFilter(data.rows, filter);
  const facets = finderFacets(data.rows, filter, {
    categories: data.categories, subs: data.subs,
  });
  const families=finderFamilies(sortFinderRows(found,filter.sort));
  const pages = finderPages(families.length);
  /**
   * Clamped to what exists. `?page=400` on a 54-page list used to render an
   * empty `<ul>` with the total still saying 3,204 — a blank screen that reads
   * as „the list is broken" rather than „there is no page 400". Found by
   * walking the real screen, not by a test.
   */
  const current = Math.min(filter.page, pages);
  const pageFamilies=families.slice((current-1)*FINDER_PER_PAGE,current*FINDER_PER_PAGE);
  const page=pageFamilies.map(f=>f.members[0]);
  const { value: covers, error: coverError } = await read(finderCovers(page), new Map<string,string>());
  const countBase = applyFinderFilter(data.rows, { ...filter, visibility: undefined, correction: undefined });
  const visible = countBase.filter(r => r.visible).length;
  const corrected = countBase.filter(r => r.corrected).length;
  const count = (n: number) => error || data.textError || data.coloursError ? "—" : n.toLocaleString("ka-GE");

  return (
    <div className="ad-page">
      {error && <ReadFailure what="პროდუქტების სია" error={error} />}
      {data.coloursError && <ReadFailure what="ფერები" error={data.coloursError} />}
      {data.textError && (
        <ReadFailure what="აღწერებში ძებნა" error={data.textError} />
      )}

      <AdminPageHeader title="პროდუქტები"
        description="პროდუქტების ოჯახები, ვარიანტები და შემადგენლობა ერთ სივრცეში."
        actions={<div className="flex flex-wrap gap-2"><Link href="/admin/products/media-library" className="ad-button ad-button-secondary">მედია ბიბლიოთეკა</Link><Link href="/admin/products/media-bulk" className="ad-button ad-button-secondary">ფოტოების ატვირთვა</Link><ExportButton table="products" modern /></div>}
      />

      <ProductWorkspaceNav view="list" canImport={canImport}/>
      <details className="ad-card"><summary className="cursor-pointer font-medium">დამატებითი ხელსაწყოები</summary><div className="mt-3 flex flex-wrap gap-2"><Link href="/admin/products/variants" className="ad-button ad-button-secondary">ვარიანტების ჯგუფები</Link><Link href="/admin/bulk" className="ad-button ad-button-secondary">ძველი მასობრივი განახლება (SKU)</Link></div></details>
      {coverError && <ReadFailure what="პროდუქტების ფოტოები" error={coverError}/>}
      <AdminStats items={[
        {label:"ვარიანტები (ფილტრების მიხედვით)", value:count(countBase.length), icon:"package"},
        {label:"ხილული", value:count(visible), icon:"check"},
        {label:"დამალული / არააქტიური", value:count(countBase.length-visible)},
        {label:"ტექსტურად შესწორებული", value:count(corrected), icon:"edit"},
      ]}/>
      <ProductFilters facets={facets} total={found.length} shown={pageFamilies.reduce((n,f)=>n+f.members.length,0)} />
      <p className="ad-hint">{families.length} პროდუქტი / ოჯახი · {found.length} შესაბამისი ვარიანტი</p>

      {found.length === 0 ? (
        <AdminEmpty title={error ? "პროდუქტების სია ვერ ჩაიტვირთა" : data.rows.length === 0 ? "პროდუქტი ჯერ არ არის." : "პროდუქტი ვერ მოიძებნა"}
          description={error ? "იხილეთ შეცდომის დეტალები ზემოთ." : data.rows.length > 0 ? "შეცვალეთ ან მოხსენით ფილტრები." : undefined}
        />
      ) : (
        <>
          <AdminTable label="პროდუქტები" className="ad-products-table">
            <thead><tr><th scope="col">პროდუქტი</th><th scope="col">კატეგორია</th><th scope="col">ზომა</th><th scope="col">ხილვადობა</th><th scope="col">შესწორება</th><th scope="col">დამატების თარიღი</th><th scope="col">განახლების თარიღი</th><th scope="col">ქმედება</th></tr></thead>
            <tbody>{pageFamilies.map(family => {
              const p=family.members[0];
              const href = `/admin/products/${encodeURIComponent(p.sku)}${finderParams({...filter,page:current})}`;
              return <tr key={p.sku}>
                <td><Link href={href} className="ad-product-cell"><ProductThumbnail src={p.productId ? covers.get(p.productId) : null}/><span className="min-w-0"><strong className="block break-words">{p.name}</strong><span className="ad-hint block">შტრიხკოდი: {p.barcode ?? "მიუნიჭებელი"}</span><span className="ad-hint block">არტიკული: {p.artic ?? "—"} · დაჯგუფება: {p.grouping_code ?? "—"}</span></span></Link>{family.members.length>1&&<details className="mt-2"><summary className="cursor-pointer text-xs font-medium">{family.members.length} ვარიანტი (ფილტრის მიხედვით)</summary><div className="grid gap-2 mt-2">{family.members.map(v=><Link key={v.sku} className="block border border-line p-2 text-xs" href={`/admin/products/${encodeURIComponent(v.sku)}${finderParams({...filter,page:current})}`}><strong>{v.size||"—"} · {v.colours.join(" / ")||"—"}</strong><div>{v.barcode??v.sku} · {v.visible?"ხილული":"დამალული"}</div><div className="ad-hint">{formatDateTime(v.createdAt)} / {formatDateTime(v.updatedAt)}</div></Link>)}</div></details>}</td>
                <td>{data.categories.get(p.category) ?? (p.category || "—")}<div className="ad-hint">{p.subs.map(sub => data.subs.get(sub)?.label ?? sub).join(" · ")}</div></td>
                <td>{[...new Set(family.members.map(v=>v.size).filter(Boolean))].join(" · ")||"—"}</td>
                <td><AdminStatus tone={family.members.some(v=>v.visible)?"success":"neutral"}>{family.members.length>1?`${family.members.filter(v=>v.visible).length}/${family.members.length} ხილული`:p.active===false?"არააქტიური":p.visible?"ხილული":"დამალული"}</AdminStatus></td>
                <td>{p.corrected ? <AdminStatus tone="info">შესწორებული</AdminStatus> : <span className="ad-hint">—</span>}</td>
                <td className="whitespace-nowrap tabular-nums">{formatDateTime(p.createdAt)}</td>
                <td className="whitespace-nowrap tabular-nums">{formatDateTime(p.updatedAt)}</td>
                <td><Link href={href} className="ad-button ad-button-secondary ad-button-icon" aria-label={`შესწორება: ${p.barcode ?? p.name}`} title="შესწორება"><AdminIcon name="edit"/></Link></td>
              </tr>;
            })}</tbody>
          </AdminTable>

          {found.length > 0 && (
            <AdminPagination page={current} pages={pages} summary={`${(current-1)*60+1}–${(current-1)*60+page.length} / ${families.length}`}
              previousHref={current > 1 ? `/admin/products${finderParams({ ...filter, page: current - 1 })}` : undefined}
              nextHref={current < pages ? `/admin/products${finderParams({ ...filter, page: current + 1 })}` : undefined}
            />
          )}
        </>
      )}
    </div>
  );
}
