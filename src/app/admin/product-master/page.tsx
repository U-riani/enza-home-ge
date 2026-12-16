import { AdminPageHeader, AdminStats, AdminCard, AdminTable, AdminStatus, AdminEmpty } from "@/components/admin/ui/primitives";
import { AdminTabs } from "@/components/admin/ui/interactive";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { TemplateDownload } from "@/components/admin/TemplateDownload";
import { read, firstError } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { apexCoverage, listBatches } from "@/lib/master-import";
import { ProductMasterImport } from "@/components/admin/ProductMasterImport";

export const dynamic = "force-dynamic";

/**
 * Product Master import (§8, §9, §10, §48).
 *
 * The catalogue could be edited by migration script and nothing else; this is
 * the screen the specification asks for, and the one that fills
 * `apex_product_code` before the ERP integration needs it.
 */
export default async function AdminProductMaster() {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "catalogue.view")) return <NoPermission />;

  if (!ADMIN_DB_READY) {
    return (
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">წაკითხვა არ არის კონფიგურირებული.</p>
        <p className="mt-2 text-black/70">
          დაამატეთ <code className="bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> Vercel-ის
          Environment Variables-ში.
        </p>
      </div>
    );
  }

  const [coverageRead, batchesRead] = await Promise.all([
    read(apexCoverage(), null),
    read(listBatches(10), []),
  ]);
  const coverage = coverageRead.value;
  const batches = batchesRead.value;
  const failure = firstError(coverageRead, batchesRead);

  return <div className="ad-page">
    <AdminPageHeader title="პროდუქტები" description="Product Master — პროდუქტის ძირითადი მონაცემები, შტრიხკოდი, არტიკული და დაჯგუფების კოდი."/>
    {failure && <ReadFailure what="პროდუქტები და იმპორტის ისტორია" error={failure}/>}
    <AdminStats items={[
      {label:"სულ პროდუქტი",value:coverage?.products??"—",icon:"package"},
      {label:"ERP-თან დაკავშირებული",value:coverage?.with_apex_code??"—",icon:"check"},
      {label:"დაუკავშირებელი",value:coverage?coverage.products-coverage.with_apex_code:"—",icon:"alert"},
    ]}/>
    <AdminCard>
      <AdminTabs tabs={[
        {id:"history",label:"ბოლო ჩატვირთვები",content:<div className="grid gap-3">
          {batchesRead.error ? <ReadFailure what="იმპორტის ისტორია" error={batchesRead.error}/> : batches.length===0 ? <AdminEmpty title="იმპორტი ჯერ არ შესრულებულა"/> : <AdminTable label="იმპორტის ისტორია"><thead><tr><th>ფაილი</th><th>თარიღი</th><th>დამატებული</th><th>განახლებული</th><th>სულ სტრიქონი</th><th>სტატუსი</th></tr></thead><tbody>{batches.map(b=><tr key={b.id}><td className="font-medium break-all">{b.file_name}</td><td>{new Date(b.created_at).toLocaleString("ka-GE")}</td><td>{b.rows_created}</td><td>{b.rows_updated}</td><td>{b.rows_total}</td><td><AdminStatus tone={b.status==="APPLIED"?"success":b.status==="STAGED"?"warning":"neutral"}>{b.status==="APPLIED"?"დადასტურებული":b.status==="STAGED"?"მოლოდინში":"გაუქმებული"}</AdminStatus></td></tr>)}</tbody></AdminTable>}
        </div>},
        ...(can(who.role,"catalogue.import")?[{id:"import",label:"ახალი იმპორტი",content:<div className="grid gap-4"><TemplateDownload kind="product-master" modern/><a className="ad-back" href="/templates/README-product-master.txt" target="_blank" rel="noreferrer">სვეტების სრული აღწერა ↗</a><ProductMasterImport apexMapped={coverage?.with_apex_code??0} apexTotal={coverage?.products??0} coverageKnown={coverage!==null}/></div>}]:[]),
      ]}/>
    </AdminCard>
  </div>;
}
