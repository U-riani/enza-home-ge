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

  return (
    <div className="space-y-6">
      {failure && <ReadFailure what="იმპორტის ისტორია" error={failure} />}

      <div>
        <h1 className="text-[20px] font-semibold">პროდუქტების მართვა (Product Master)</h1>
        <p className="mt-1 text-[13px] font-light text-black/60">
          ატვირთეთ Excel, ნახეთ რა შეიცვლება და მხოლოდ შემდეგ დაადასტურეთ.
          დადასტურებამდე კატალოგში არაფერი იცვლება.
        </p>
      </div>

      {/* 🔴 the sample is GENERATED from the parser's own column table, not
          served from `public/`: the checked-in .xlsx that used to live here
          could rename a column out from under `MASTER_FIELDS` with nothing
          able to notice. `TemplateDownload` has the full reasoning. */}
      <TemplateDownload kind="product-master" />

      <p className="text-[12px] font-light">
        <a href="/templates/README-product-master.txt" target="_blank" rel="noreferrer" className="underline underline-offset-4">
          სვეტების სრული აღწერა (ტექსტი)
        </a>
      </p>

      <ProductMasterImport
        apexMapped={coverage?.with_apex_code ?? 0}
        apexTotal={coverage?.products ?? 0}
      />

      {batches.length > 0 && (
        <div className="border border-line">
          <div className="border-b border-line bg-surface px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.04em]">
            ბოლო ჩატვირთვები
          </div>
          <ul className="divide-y divide-line text-[12px]">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
                <span className="font-medium">{b.file_name}</span>
                <span className="text-black/55">
                  {new Date(b.created_at).toLocaleString("ka-GE")}
                </span>
                <span className={b.status === "APPLIED" ? "text-[#1b7a3d]" : "text-black/55"}>
                  {b.status === "APPLIED" ? "დადასტურებული" : b.status === "STAGED" ? "მოლოდინში" : "გაუქმებული"}
                </span>
                <span className="font-light text-black/60">
                  +{b.rows_created} / ~{b.rows_updated} / {b.rows_total} სტრიქონი
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
