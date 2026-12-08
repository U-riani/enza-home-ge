import { ExportButton } from "@/components/admin/ExportButton";
import Link from "next/link";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { listHistory } from "@/lib/admin-modules";

export const dynamic = "force-dynamic";

const FILTERS: [string, string][] = [
  ["", "ყველა"],
  ["product", "პროდუქტი"],
  ["order", "შეკვეთა"],
  ["price_version", "ფასები"],
  ["inventory", "მარაგი"],
  ["promotion", "კამპანია"],
  ["setting", "პარამეტრი"],
  ["import_batch", "იმპორტი"],
];

/**
 * Product history and order history (§31.12, §31.13, §37, §38).
 *
 * One trail with a filter rather than two screens: every module already
 * writes to `audit_log` (§39), and splitting it would mean two places to
 * look for "who changed this".
 */
export default async function AdminHistory({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "history.view")) return <NoPermission />;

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

  const { type = "" } = await searchParams;
  const { value: rows, error } = await read(listHistory(type || null), []);

  return (
    <div className="space-y-6">
      {error && <ReadFailure what="ისტორია" error={error} />}

      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-[20px] font-semibold">ცვლილებების ისტორია</h1>
          <ExportButton table="history" />
        </div>
        <p className="mt-1 text-[13px] font-light text-black/60">
          პროდუქტის, შეკვეთის, ფასის, მარაგისა და კამპანიის ყველა მნიშვნელოვანი ცვლილება —
          ვინ, როდის, რა იყო და რა გახდა.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <Link
            key={value || "all"}
            href={value ? `/admin/history?type=${value}` : "/admin/history"}
            className={`border px-3 py-1 text-[12px] ${
              type === value ? "border-black bg-black text-white" : "border-line-strong"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="border border-line py-16 text-center text-[13px] font-light text-black/55">
          ამ ტიპის ჩანაწერი ჯერ არ არის.
        </div>
      ) : (
        <div className="overflow-x-auto border border-line">
          <table className="w-full min-w-[1000px] text-left text-[12px]">
            <thead className="bg-surface text-[11px] uppercase tracking-[0.04em]">
              <tr>
                <th className="px-3 py-2 font-semibold">როდის</th>
                <th className="px-3 py-2 font-semibold">რა</th>
                <th className="px-3 py-2 font-semibold">ველი</th>
                <th className="px-3 py-2 font-semibold">იყო → გახდა</th>
                <th className="px-3 py-2 font-semibold">ვინ შეცვალა</th>
                <th className="px-3 py-2 font-semibold">კონსულტანტი</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 align-top whitespace-nowrap text-black/60">
                    {new Date(r.changed_at).toLocaleString("ka-GE")}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <span className="block font-medium">{r.subject ?? r.entity_type}</span>
                    <span className="block text-[11px] font-light text-black/55">
                      {r.entity_type} · {r.action}
                    </span>
                  </td>
                  <td className="px-3 py-2 align-top">{r.field ?? "—"}</td>
                  <td className="px-3 py-2 align-top">
                    <span className="text-black/55">{r.old_value ?? "—"}</span>
                    {" → "}
                    <span className="font-medium">{r.new_value ?? "—"}</span>
                    {r.reason && (
                      <span className="block text-[11px] font-light text-black/55">{r.reason}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 align-top text-black/60">{r.changed_by ?? "—"}</td>
                  <td className="px-3 py-2 align-top text-black/60">{r.consultant ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="space-y-1 text-[11px] font-light leading-4 text-black/55">
        <p>
          <strong className="font-medium">„ვინ შეცვალა"</strong> — ის ანგარიში, რომელმაც
          ეს კონკრეტული ცვლილება შეინახა. „admin" მაშინ წერია, როცა პანელში ჯერ
          ანგარიშები არ არის და ყველა საერთო პაროლით შედის; ანგარიშების შექმნის
          შემდეგ ყოველ სტრიქონში კონკრეტული ელფოსტა ჩანს.
        </p>
        <p>
          <strong className="font-medium">„კონსულტანტი"</strong> — შეკვეთაზე
          პასუხისმგებელი თანამშრომელი. ეს ორი ყოველთვის ერთი და იგივე არ არის:
          მენეჯერს სტატუსი კონსულტანტის სანაცვლოდ შეუძლია შეცვალოს. ეს სვეტი
          აჩვენებს, ვინ არის შეკვეთაზე <em>ამჟამად</em> — კონსულტანტის შეცვლა
          ცალკე სტრიქონად იწერება („consultant: იყო → გახდა").
        </p>
      </div>
    </div>
  );
}
