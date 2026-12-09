import Link from "next/link";
import { AdminPageHeader, AdminStats, AdminCard, AdminIcon } from "@/components/admin/ui/primitives";
import { AdminTabs } from "@/components/admin/ui/interactive";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { identity } from "@/lib/staff-admin";
import { sizedProducts, variantGroups } from "@/lib/products-admin";
import { suggestVariantGroups } from "@/lib/variants";
import { VariantSuggestions, type SuggestedFamily } from "@/components/admin/VariantSuggestions";
import { AutogroupButton, VariantGroups } from "@/components/admin/VariantGroups";

export const dynamic = "force-dynamic";

/**
 * Suggested size families (owner's item 5).
 *
 * Why this screen exists rather than an importer: nothing in either data
 * source says which products are the same item in another size. The ERP's
 * `master_product_id` is unique on all 1,280 linked rows, and names alone
 * group families that mix colours and sizes. So the safe subset — the families
 * whose sizes are all different — is offered here for one click, and
 * everything else is left to the per-product screen.
 */
export default async function AdminVariants() {
  const who = await identity();
  if (!can(who.role, "catalogue.edit")) return <NoPermission />;

  const [{ value: products, error }, { value: groups, error: groupsError }] = await Promise.all([
    read(sizedProducts(), []),
    read(variantGroups(), []),
  ]);
  const inGroups = groups.reduce((n, g) => n + g.members.length, 0);
  const groupBySku = new Map(products.map((p) => [p.sku, p.group]));
  const suggestions = suggestVariantGroups(
    products.map((p) => ({ sku: p.sku, name: p.name, size: p.size })),
  );

  const families: SuggestedFamily[] = suggestions.map((s) => ({
    group: s.group,
    members: s.members,
    existing: [
      ...new Set(s.members.map((m) => groupBySku.get(m.sku)).filter((g): g is string => !!g)),
    ],
  }));

  // one already sharing a single key needs no decision; it is counted, not listed
  const settled = families.filter(
    (f) => f.existing.length === 1 && f.members.every((m) => groupBySku.get(m.sku) === f.existing[0]),
  );
  const open = families.filter((f) => !settled.includes(f));
  const grouped = products.filter((p) => p.group).length;

  return <div className="ad-page">
    <Link href="/admin/products" className="ad-back"><AdminIcon name="left"/>პროდუქტის შესწორება</Link>
    <AdminPageHeader title="ზომების ჯგუფები" description="ერთი პროდუქტის ზომებისა და ფერების ვარიანტების მართვა."/>
    {error && <ReadFailure what="პროდუქტები" error={error}/>}
    {groupsError && <ReadFailure what="არსებული ჯგუფები" error={groupsError}/>}
    <AdminStats items={[
      {label:"ზომიანი პროდუქტები",value:error?"—":products.length},
      {label:"დაჯგუფებული ზომიანი პროდუქტები",value:error?"—":grouped},
      {label:"არსებული ჯგუფები",value:groupsError?"—":groups.length},
      {label:"შემოთავაზებები",value:error?"—":open.length},
    ]}/>
    <AdminCard className="ad-variant-navigation">
      <AdminTabs label="ზომების ჯგუფების სექციები" tabs={[
        {id:"groups",label:`არსებული ჯგუფები (${groupsError?"—":groups.length})`,content:groupsError?<ReadFailure what="არსებული ჯგუფები" error={groupsError}/>:<VariantGroups groups={groups}/>},
        {id:"suggestions",label:`შემოთავაზებები (${error?"—":open.length})`,content:error?<ReadFailure what="შემოთავაზებები" error={error}/>:<VariantSuggestions families={open}/>},
        {id:"auto",label:"ავტომატური დაჯგუფება",content:groupsError?<ReadFailure what="არსებული ჯგუფები" error={groupsError}/>:<AutogroupButton grouped={inGroups}/>},
      ]}/>
    </AdminCard>
  </div>;
}
