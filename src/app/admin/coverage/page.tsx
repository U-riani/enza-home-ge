import { ADMIN_DB_READY } from "@/lib/admin-db";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { coverage } from "@/lib/coverage-admin";
import { GROUP_LABEL, GROUP_NOTE, groupOf, type CoverageGroup } from "@/lib/coverage";
import { formatNumber } from "@/lib/format";
import {
  Empty, Figures, NoPermission, NotConfigured, ScreenHead,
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
  searchParams: Promise<{ q?: string; group?: string }>;
}) {
  if (!ADMIN_DB_READY) return <NotConfigured />;
  const who = await identity();
  if (!can(who.role, "catalogue.view")) return <NoPermission />;

  const { q = "", group = "selling" } = await searchParams;
  const { summary, unlinked } = await coverage();

  const needle = q.trim().toLowerCase();
  const rows = unlinked
    .filter((p) => groupOf(p) === group)
    .filter((p) => !needle
      || p.sku.toLowerCase().includes(needle)
      || p.name_ka.toLowerCase().includes(needle)
      || (p.brand ?? "").toLowerCase().includes(needle));

  return (
    <div className="space-y-6">
      <ScreenHead
        title="ERP-ის დაფარვა"
        lead="ღამის სინქრონიზაცია მხოლოდ იმ პროდუქტს წვდება, რომელსაც APEX-ის კოდი აქვს
              (§10). დანარჩენებზე მარაგი არასდროს მოვა — ეს პროგრამის და არა მონაცემის
              ხარვეზი არ არის, ამიტომ აქ ზუსტად ის სტრიქონებია, რომლებიც ERP-ში უნდა გასწორდეს."
              exportTable="coverage"
      />

      <Figures
        cells={[
          ["კატალოგი", summary.products],
          ["დაკავშირებული", `${formatNumber(summary.linked)} · ${summary.percentLinked}%`],
          ["დაუკავშირებელი", summary.unlinked],
          ["იყიდება ახლა, მარაგის გარეშე", summary.groups.selling],
        ]}
      />

      <div className="flex flex-wrap gap-2">
        {ORDER.map((g) => (
          <a
            key={g}
            href={`/admin/coverage?group=${g}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={`border px-3 py-1 text-[12px] ${
              group === g ? "border-black bg-black text-white" : "border-line-strong hover:border-black"
            }`}
          >
            {GROUP_LABEL[g]} ({formatNumber(summary.groups[g])})
          </a>
        ))}
      </div>

      <p className="border border-line bg-surface p-3 text-[12px] font-light leading-5">
        {GROUP_NOTE[(group as CoverageGroup) ?? "selling"] ?? GROUP_NOTE.selling}
      </p>

      <form className="flex flex-wrap gap-2">
        <input type="hidden" name="group" value={group} />
        <input
          name="q"
          defaultValue={q}
          placeholder="SKU, დასახელება ან ბრენდი"
          className="h-9 w-full max-w-[320px] border border-line-strong px-3 text-[12px] outline-none focus:border-black"
        />
        <button type="submit" className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px]">
          ძებნა
        </button>
      </form>

      {rows.length === 0 ? (
        <Empty text={q ? "ამ ძებნაზე პროდუქტი ვერ მოიძებნა." : "ამ ჯგუფში პროდუქტი არ არის."} />
      ) : (
        <div className="border border-line">
          <p className="border-b border-line bg-surface px-4 py-2 text-[11px] font-light text-black/60">
            {formatNumber(rows.length)} პროდუქტი
            {rows.length > 200 && " · ქვემოთ ნაჩვენებია პირველი 200, დანარჩენი CSV-ში"}
          </p>
          <ul className="divide-y divide-line text-[12px]">
            {rows.slice(0, 200).map((p) => (
              <li key={p.sku} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
                <span className="font-medium">{p.sku}</span>
                <span className="min-w-[200px] flex-1">{p.name_ka}</span>
                {p.brand && <span className="text-black/55">{p.brand}</span>}
                <span className="text-[11px] text-black/55">
                  {p.priced ? "ფასი აქვს" : "ფასის გარეშე"}
                  {!p.is_visible && " · დამალული"}
                  {!p.is_active && " · გამორთული"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
