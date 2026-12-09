import Link from "next/link";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { ExportButton } from "@/components/admin/ExportButton";
import { AdminPageHeader, AdminCard, AdminStats, AdminAlert, AdminTable, AdminSearch, AdminButton, AdminStatus, AdminEmpty, AdminPagination } from "@/components/admin/ui/primitives";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { coverage } from "@/lib/coverage-admin";
import { GROUP_LABEL, GROUP_NOTE, groupOf, type CoverageGroup } from "@/lib/coverage";
import { formatNumber } from "@/lib/format";
import {
  NoPermission, NotConfigured,
} from "@/components/admin/screen";

export const dynamic = "force-dynamic";

const ORDER: CoverageGroup[] = ["selling", "visible", "dormant"];

/**
 * ERP coverage (§10).
 *
 * The nightly sync works, and it can only ever reach products that carry an
 * `apex_product_code`. This screen exists because the gap is not a software
 * problem: 1,983 products have no counterpart in the ERP mirror, their stock
 * will never arrive, and the only thing that fixes it is somebody editing data
 * in the other system. So the rows are named, grouped by how much they matter
 * today, and downloadable as a file that can be sent on.
 */
export default async function AdminCoverage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; group?: string; page?: string }>;
}) {
  if (!ADMIN_DB_READY) return <NotConfigured />;
  const who = await identity();
  if (!can(who.role, "catalogue.view")) return <NoPermission />;

  const params=await searchParams;
  const q=typeof params.q==="string"?params.q.slice(0,100):"";
  const group=ORDER.includes(params.group as CoverageGroup)?params.group as CoverageGroup:"selling";
  const {value,error}=await read(coverage(),null);
  const header=<AdminPageHeader title="ERP-ის დაფარვა" description="APEX-ის კოდის გარეშე პროდუქტების დიაგნოსტიკა და მარაგის სინქრონიზაციის დაფარვა." actions={<ExportButton table="coverage" modern/>}/>;
  if(error||!value)return <div className="ad-page">{header}<ReadFailure what="ERP-ის დაფარვა" error={error??"მონაცემები არ არის."}/></div>;
  const {summary,unlinked}=value;
  const needle=q.trim().toLowerCase();
  const rows=unlinked.filter(p=>groupOf(p)===group).filter(p=>!needle||[p.sku,p.name_ka,p.brand??""].some(v=>v.toLowerCase().includes(needle)));
  const size=50,pages=Math.max(1,Math.ceil(rows.length/size));
  const requested=Number(params.page);
  const page=Math.min(pages,Number.isInteger(requested)&&requested>0?requested:1);
  const href=(g:CoverageGroup,n=1)=>"/admin/coverage?"+new URLSearchParams({group:g,...(q?{q}:{}),...(n>1?{page:String(n)}:{})});
  return <div className="ad-page">
    {header}
    <AdminStats items={[
      {label:"სულ პროდუქტი",value:formatNumber(summary.products)},
      {label:"დაკავშირებული",value:formatNumber(summary.linked),icon:"check"},
      {label:"დაუკავშირებელი",value:formatNumber(summary.unlinked),icon:"alert"},
      {label:"იყიდება, ERP-ის კოდის გარეშე",value:formatNumber(summary.groups.selling)},
    ]}/>
    <AdminCard><div className="ad-coverage-overview">
      <div className="ad-coverage-ring" style={{background:`conic-gradient(var(--ad-primary) ${summary.percentLinked}%, var(--ad-border) 0)`}}><div><strong>{summary.percentLinked}%</strong><span className="ad-hint">დაფარვა</span></div></div>
      <div className="min-w-0"><h2 className="ad-card-title">APEX-ის კოდის დაფარვა</h2><p className="ad-hint">მხოლოდ დაკავშირებულ პროდუქტებს შეუძლიათ ERP-დან მარაგის მონაცემების მიღება.</p><p className="mt-2 font-semibold">{formatNumber(summary.linked)} / {formatNumber(summary.products)} პროდუქტი</p></div>
    </div></AdminCard>
    {summary.groups.selling>0&&<AdminAlert tone="warning">{formatNumber(summary.groups.selling)} პროდუქტი იყიდება, მაგრამ ERP-ის კოდი არ აქვს. მარაგი ხელით უნდა შემოწმდეს.</AdminAlert>}
    <AdminCard>
      <div className="grid gap-4">
        <nav className="ad-actions" aria-label="დაფარვის ჯგუფები">{ORDER.map(g=><Link key={g} href={href(g)} aria-current={group===g?"page":undefined} className={`ad-button ad-button-${group===g?"primary":"secondary"}`}>{GROUP_LABEL[g]} ({formatNumber(summary.groups[g])})</Link>)}</nav>
        <p className="ad-hint">{GROUP_NOTE[group]}</p>
        <form className="ad-toolbar"><input type="hidden" name="group" value={group}/><AdminSearch name="q" defaultValue={q} placeholder="SKU, დასახელება ან ბრენდი" label="პროდუქტის ძიება"/><AdminButton type="submit" icon="search" variant="primary">ძიება</AdminButton></form>
        {rows.length===0?<AdminEmpty title="პროდუქტი ვერ მოიძებნა"/>:<AdminTable label="ERP-ის კოდის გარეშე პროდუქტები" className="min-w-[650px]"><thead><tr><th>SKU</th><th>პროდუქტი</th><th>ბრენდი</th><th>ფასი</th><th>ხილვადობა</th><th>ERP კოდი</th></tr></thead><tbody>{rows.slice((page-1)*size,page*size).map(p=><tr key={p.sku}><td>{p.sku}</td><td>{can(who.role,"catalogue.edit")?<Link className="ad-back" href={`/admin/products/${encodeURIComponent(p.sku)}`}>{p.name_ka}</Link>:p.name_ka}</td><td>{p.brand??"—"}</td><td>{p.priced?"აქვს":"არ აქვს"}</td><td><AdminStatus tone={p.is_visible&&p.is_active?"success":"neutral"}>{!p.is_active?"არააქტიური":p.is_visible?"ხილული":"დამალული"}</AdminStatus></td><td><AdminStatus tone="warning">არ არის</AdminStatus></td></tr>)}</tbody></AdminTable>}
        <AdminPagination page={page} pages={pages} summary={`${rows.length} პროდუქტი`} previousHref={page>1?href(group,page-1):undefined} nextHref={page<pages?href(group,page+1):undefined}/>
      </div>
    </AdminCard>
  </div>;
}
