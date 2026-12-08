import Link from "next/link";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";

export const dynamic = "force-dynamic";

/**
 * The stock Excel upload used to live here.
 *
 * It is not reimplemented on Supabase on purpose: APEX becomes the source of
 * physical stock (§3.1, §17), and rebuilding a spreadsheet path that the
 * integration replaces within days would be thrown away. The screen says so
 * rather than offering an upload that answers 501.
 */
export default async function AdminInventoryMoved() {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "stock.view")) return <NoPermission />;

  return (
    <div className="space-y-4">
      <h1 className="text-[20px] font-semibold">მარაგების მართვა</h1>
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">Excel-ით ატვირთვა გაჩერებულია.</p>
        <p className="mt-2 text-black/70">
          მარაგის ფიზიკური რაოდენობა APEX-იდან მოვა (სპეციფიკაცია §3.1, §17) — ამიტომ
          ცხრილით ატვირთვა აღარ გვჭირდება. მარაგის ახალი მოდელი — APEX-ის რაოდენობა,
          რეზერვები, ხელით კორექტირება და ხელმისაწვდომი — უკვე მზადაა.
        </p>
        <Link href="/admin/stock" className="eh-btn eh-btn--outlined mt-4">
          მარაგზე გადასვლა
        </Link>
      </div>
    </div>
  );
}
