import Link from "next/link";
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

  return (
    <div className="space-y-6">
      {error && <ReadFailure what="პროდუქტები" error={error} />}
      {groupsError && <ReadFailure what="არსებული ჯგუფები" error={groupsError} />}

      <div>
        <p className="text-[11px] font-light text-black/55">
          <Link href="/admin/products" className="underline">პროდუქტის შესწორება</Link>
        </p>
        <h1 className="mt-1 text-[20px] font-semibold">ზომების ჯგუფები</h1>
        <p className="mt-1 max-w-[760px] text-[12px] font-light leading-5 text-black/60">
          ერთი ნივთის სხვადასხვა ზომა ცალკე პროდუქტია, ამიტომ „ზომის არჩევანი"
          პროდუქტების დაკავშირებას მოითხოვს. ქვემოთ მხოლოდ ის ოჯახებია, სადაც
          ყველა პროდუქტს სხვადასხვა ზომა აქვს — სადაც ზომა მეორდება, გამყოფი
          ფერია და არა ზომა, ამიტომ ავტომატურად არ შემოგთავაზდებათ.
        </p>
        <p className="mt-2 text-[12px] font-light text-black/60">
          ზომიანი პროდუქტი: <span className="font-medium text-black">{products.length}</span>
          {" · "}უკვე დაჯგუფებული: <span className="font-medium text-black">{grouped}</span>
          {" · "}შემოთავაზება: <span className="font-medium text-black">{open.length}</span>
          {settled.length > 0 && <> {" · "}დადასტურებული ოჯახი: {settled.length}</>}
        </p>
      </div>

      <AutogroupButton grouped={inGroups} />

      <section>
        <h2 className="text-[15px] font-semibold">არსებული ჯგუფები</h2>
        <p className="mt-1 max-w-[760px] text-[12px] font-light leading-5 text-black/60">
          კატალოგში ერთი ჯგუფი ერთი ბარათია, პროდუქტის გვერდზე კი ზომისა და
          ფერის არჩევანი. ახალი ზომა ჯგუფს აქედან მიებმება — SKU და „მიბმა".
        </p>
        <div className="mt-3">
          <VariantGroups groups={groups} />
        </div>
      </section>

      <section>
        <h2 className="text-[15px] font-semibold">შემოთავაზებული ოჯახები</h2>
        <p className="mt-1 text-[12px] font-light text-black/60">
          ზომებით გაყოფილი ოჯახები, რომლებიც ერთი დაწკაპუნებით დასტურდება.
        </p>
        <div className="mt-3">
          <VariantSuggestions families={open} />
        </div>
      </section>
    </div>
  );
}
