import { ExportButton } from "@/components/admin/ExportButton";
import type { ExportId } from "@/lib/export-tables";
import Link from "next/link";

/**
 * The parts every admin list screen repeats.
 *
 * Five modules arrived at once (§31.3, §31.9–§31.11, §31.14) and they differ
 * only in their columns. Without this they would be five copies of the same
 * guard, the same filter row and the same "showing 200 of 412" line, which is
 * five places to fix the day one of them is wrong.
 */

export function NotConfigured() {
  return (
    <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
      <p className="font-medium text-black">წაკითხვა არ არის კონფიგურირებული.</p>
      <p className="mt-2 text-black/70">
        დაამატეთ <code className="bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> Vercel-ში.
      </p>
    </div>
  );
}

/**
 * A module this person's role does not include (§31.17).
 *
 * Every page checks for itself. The navigation already hides what a role
 * cannot use, but a hidden link is still a URL, and "not in the menu" is not
 * a permission.
 */
export function NoPermission() {
  return (
    <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
      <p className="font-medium text-black">ამ გვერდის უფლება არ გაქვთ.</p>
      <p className="mt-2 text-black/70">
        თქვენი როლი ამ მოდულს არ მოიცავს — უფლებებს ანგარიშის მფლობელი ცვლის.
      </p>
    </div>
  );
}

export function ScreenHead({
  title, lead, exportTable,
}: {
  title: string;
  lead: string;
  /** the table this screen shows, when it may be downloaded (owner, 2026-11-14) */
  exportTable?: ExportId;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-[20px] font-semibold">{title}</h1>
        {exportTable && <ExportButton table={exportTable} />}
      </div>
      <p className="mt-1 max-w-3xl text-[13px] font-light leading-6 text-black/60">{lead}</p>
    </div>
  );
}

/** Status filters as links, so a filtered screen has its own URL to share. */
export function FilterLinks({
  base, param, active, options,
}: {
  base: string;
  param: string;
  active: string;
  options: [string, string][];
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([value, text]) => (
        <Link
          key={value || "all"}
          href={value ? `${base}?${param}=${encodeURIComponent(value)}` : base}
          className={`border px-3 py-1 text-[12px] ${
            active === value ? "border-black bg-black text-white" : "border-line-strong hover:border-black"
          }`}
        >
          {text}
        </Link>
      ))}
    </div>
  );
}

export function Figures({ cells }: { cells: [string, string | number][] }) {
  return (
    <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
      {cells.map(([label, value]) => (
        <div key={label} className="bg-white px-4 py-3">
          <p className="text-[11px] font-light uppercase tracking-[0.04em] text-black/55">{label}</p>
          <p className="text-[16px] font-semibold">
            {typeof value === "number" ? value.toLocaleString("ka-GE") : value}
          </p>
        </div>
      ))}
    </div>
  );
}

/**
 * A read that failed, said out loud.
 *
 * The database's own message is kept: for these screens the likely fault is a
 * query this code wrote, and "could not read" would send an admin looking at
 * their data instead.
 */
export function ReadError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div className="border border-sale bg-[#fdf1f1] p-3 text-[12px] font-light leading-5">
      <p className="font-medium text-sale">ეს სია ვერ წაიკითხა — ქვემოთ ცარიელია შეცდომის გამო, არა იმიტომ, რომ ჩანაწერი არ არის.</p>
      <p className="mt-1 break-all text-black/70">{error}</p>
    </div>
  );
}

export function Window({ note }: { note: string | null }) {
  if (!note) return null;
  return <p className="text-[11px] font-light text-black/55">{note}</p>;
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="border border-line py-16 text-center text-[13px] font-light text-black/55">
      {text}
    </div>
  );
}

/** A link to the order this row belongs to — the orders screen is the detail view. */
export function OrderLink({ number }: { number: string | null | undefined }) {
  if (!number) return <span className="text-black/55">—</span>;
  return (
    <Link href="/admin/orders" className="font-medium hover:text-enza-blue-deep">
      {number}
    </Link>
  );
}
