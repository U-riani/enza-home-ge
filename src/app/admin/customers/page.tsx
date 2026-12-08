import { ExportButton } from "@/components/admin/ExportButton";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { listCustomers } from "@/lib/admin-modules";

export const dynamic = "force-dynamic";

const money = (v: string | null) =>
  `${Number(v ?? 0).toLocaleString("ka-GE", { minimumFractionDigits: 2 })} ₾`;

/** Customers / users (§31.4). */
export default async function AdminCustomers({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "customers.view")) return <NoPermission />;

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

  const { q = "" } = await searchParams;
  const { value: customers, error } = await read(listCustomers(q || null), []);

  return (
    <div className="space-y-6">
      {error && <ReadFailure what="მომხმარებლები" error={error} />}

      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-[20px] font-semibold">მომხმარებლები</h1>
          <ExportButton table="customers" />
        </div>
        <p className="mt-1 text-[13px] font-light text-black/60">
          დარეგისტრირებული კლიენტები, ნომრის დადასტურების სტატუსი და შეკვეთების ისტორია.
        </p>
      </div>

      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="ელფოსტა, ტელეფონი ან სახელი"
          className="h-9 w-full max-w-[320px] border border-line-strong px-3 text-[12px] outline-none focus:border-black"
        />
        <button type="submit" className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px]">ძებნა</button>
      </form>

      {customers.length === 0 ? (
        <div className="border border-line py-16 text-center text-[13px] font-light leading-6 text-black/55">
          <p>რეგისტრირებული მომხმარებელი ჯერ არ არის.</p>
          <p className="mt-2">
            რეგისტრაციისთვის Supabase-ს ელფოსტის გამგზავნი სჭირდება — სანამ custom SMTP
            არ არის მიერთებული, დამადასტურებელი წერილი არ იგზავნება.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto border border-line">
          <table className="w-full min-w-[860px] text-left text-[12px]">
            <thead className="bg-surface text-[11px] uppercase tracking-[0.04em]">
              <tr>
                <th className="px-3 py-2 font-semibold">კლიენტი</th>
                <th className="px-3 py-2 font-semibold">ტელეფონი</th>
                <th className="px-3 py-2 font-semibold">რეგისტრაცია</th>
                <th className="px-3 py-2 font-semibold">ბოლო შესვლა</th>
                <th className="px-3 py-2 text-right font-semibold">შეკვეთა</th>
                <th className="px-3 py-2 text-right font-semibold">ჯამი</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {customers.map((c) => (
                <tr key={c.id}>
                  <td className="px-3 py-2 align-top">
                    <span className="block font-medium">
                      {[c.first_name, c.last_name].filter(Boolean).join(" ") || "—"}
                    </span>
                    {c.email && (
                      <a href={`mailto:${c.email}`} className="block text-[11px] font-light text-black/55">
                        {c.email}
                      </a>
                    )}
                    {c.provider && c.provider !== "email" && (
                      <span className="block text-[11px] font-light text-black/55">{c.provider}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 align-top">
                    {c.phone ? (
                      <a href={`tel:${c.phone}`} className="underline underline-offset-2">{c.phone}</a>
                    ) : (
                      <span className="text-black/55">—</span>
                    )}
                    <span className={`block text-[11px] ${c.phone_verified_at ? "text-[#1b7a3d]" : "text-[#9a6b00]"}`}>
                      {c.phone_verified_at ? "დადასტურებულია" : "დაუდასტურებელია"}
                    </span>
                  </td>
                  <td className="px-3 py-2 align-top text-black/60">
                    {new Date(c.created_at).toLocaleDateString("ka-GE")}
                  </td>
                  <td className="px-3 py-2 align-top text-black/60">
                    {c.last_sign_in_at ? new Date(c.last_sign_in_at).toLocaleDateString("ka-GE") : "—"}
                  </td>
                  <td className="px-3 py-2 text-right align-top tabular-nums">{c.orders_count}</td>
                  <td className="px-3 py-2 text-right align-top tabular-nums">{money(c.orders_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
