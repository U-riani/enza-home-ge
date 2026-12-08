import Link from "next/link";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";

export const dynamic = "force-dynamic";

/**
 * The MTS/MTO upload used to live here. Orderability and lead times belong to
 * the ERP, so this waits for the APEX integration rather than being rebuilt
 * on a spreadsheet that would be retired on arrival.
 */
export default async function AdminMasterMoved() {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "catalogue.import")) return <NoPermission />;

  return (
    <div className="space-y-4">
      <h1 className="text-[20px] font-semibold">MTS / MTO</h1>
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">Excel-ით ატვირთვა გაჩერებულია.</p>
        <p className="mt-2 text-black/70">
          შეკვეთადობა და წარმოების ვადები ERP-ის მონაცემებია და APEX-ის ინტეგრაციასთან
          ერთად მოვა. მანამდე საიტი იყენებს ბოლო ატვირთულ ფაილს, რომელიც კოდშია
          ჩაშენებული.
        </p>
        <Link href="/admin/stock" className="eh-btn eh-btn--outlined mt-4">
          მარაგზე გადასვლა
        </Link>
      </div>
    </div>
  );
}
