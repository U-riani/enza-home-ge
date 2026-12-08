import Link from "next/link";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";

export const dynamic = "force-dynamic";

/**
 * This screen parsed a stock or MTS/MTO workbook and reported what it would
 * do — and then wrote nothing, which it said in small print at the bottom.
 *
 * It is replaced rather than kept because both of its jobs now exist for
 * real: the Product Master import writes to the catalogue, and physical
 * stock comes from APEX. Keeping a demo importer beside two working ones is
 * how an owner uploads a file to the wrong screen and believes it landed.
 *
 * Removing it also takes the last copy of the compiled catalogue out of the
 * admin bundle — this page imported `PRODUCTS`, all 1.3 MB of it.
 */
export default async function AdminImportMoved() {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "catalogue.import")) return <NoPermission />;

  return (
    <div className="space-y-4">
      <h1 className="text-[20px] font-semibold">ფაილის ატვირთვა</h1>
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">ეს ეკრანი გაიყო ორად.</p>
        <ul className="mt-3 space-y-2 text-black/70">
          <li>
            · <strong className="font-medium text-black">პროდუქტები</strong> — დასახელება,
            კატეგორია, APEX კოდი, SEO: ატვირთვა რეალურად ინახება.
          </li>
          <li>
            · <strong className="font-medium text-black">ფასები</strong> — ვერსიებით და
            უკან დაბრუნების შესაძლებლობით.
          </li>
          <li>
            · <strong className="font-medium text-black">მარაგი და MTS/MTO</strong> —
            APEX-ის ინტეგრაციიდან მოვა, ატვირთვა აღარ გვჭირდება.
          </li>
        </ul>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/admin/product-master" className="eh-btn eh-btn--filled">პროდუქტები</Link>
          <Link href="/admin/pricing" className="eh-btn eh-btn--outlined">ფასები</Link>
          <Link href="/admin/stock" className="eh-btn eh-btn--outlined">მარაგი</Link>
        </div>
      </div>
    </div>
  );
}
