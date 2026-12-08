import type { Metadata } from "next";
import Link from "next/link";
import "../globals.css";
import { BODY_FONT, FONT_VARIABLES } from "@/lib/fonts";
import { DEFAULT_LOCALE, HTML_LANG } from "@/lib/locale";
import { NAV, ROLE_LABEL, can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { SignIn } from "@/components/admin/SignIn";
import { SignOut } from "@/components/admin/SignOut";

export const metadata: Metadata = {
  title: "მონაცემთა მართვა",
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Admin shell — outside the public site chrome, structurally.
 *
 * 🔴 THIS IS NOW A ROOT LAYOUT (2026-11-19, second change of the day). The
 * storefront's document moved to `app/[lang]/layout.tsx` so that each
 * language could have its own address and its own `<html lang>`, which left
 * the app with no top-level layout — the arrangement Next calls multiple root
 * layouts. So the panel carries its own `<html>`, `<body>`, stylesheet and
 * fonts, and it is `lang="ka"` for good: the owner asked for GEO/ENG on the
 * public site only, and the panel is Georgian.
 *
 * It also means the shop's header, category bar and footer cannot reach these
 * pages even by accident — this section is not inside `[lang]` and renders
 * nothing of `components/layout/SiteShell.tsx`. Until 2026-11-19 the chrome
 * lived in the one root layout and framed every screen here.
 *
 * The working area is deliberately wider than the shop's 1278px column. The
 * storefront is a reading width; this is a panel of tables, long product names
 * and photograph grids, and the extra room is the point. It is set here rather
 * than by widening `.eh-container`, which the whole storefront reads.
 *
 * Access is gated in `src/middleware.ts` (HTTP Basic, fail-closed when the
 * credentials env vars are absent). Nothing here is reachable from the public
 * navigation or the sitemap.
 */
const SHELL = "mx-auto w-full max-w-[1760px] px-4 lg:px-8";
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // §31.17: who this is, and therefore which modules exist for them. While no
  // account has been created the answer is "the shared password, everything",
  // which is how the panel worked before accounts existed.
  const who = await identity();
  const groups = NAV
    .map((group) => ({
      label: group.label,
      links: group.links.filter(([, , permission]) => can(who.role, permission)),
    }))
    .filter((group) => group.links.length > 0);

  return (
    <html lang={HTML_LANG[DEFAULT_LOCALE]} className={FONT_VARIABLES}>
    <body style={{ fontFamily: BODY_FONT }}>
    <div className="min-h-screen bg-surface">
      <header className="border-b border-line bg-white">
        <div className={`${SHELL} flex flex-wrap items-center justify-between gap-3 py-4`}>
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.06em]">
              ენზა ჰოუმი — მონაცემთა მართვა
            </p>
            <p className="text-[11px] font-light text-black/55">
              შიდა ინსტრუმენტი — არ არის საჯარო საიტის ნაწილი
            </p>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-3 text-[12px]">
            {groups.map((group) => (
              <div key={group.label}>
                <p className="mb-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-black/55">
                  {group.label}
                </p>
                <div className="flex gap-3">
                  {group.links.map(([href, text]) => (
                    <Link key={href} href={href} className="hover:text-enza-blue-deep">
                      {text}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            <div className="self-end">
              {who.mode === "staff" ? (
                <p className="text-[11px] font-light text-black/55">
                  {who.staff.full_name} · {ROLE_LABEL[who.role]} ·{" "}
                  <SignOut label="გასვლა" />
                </p>
              ) : null}
              <Link href="/" className="text-black/55 hover:text-enza-blue-deep">
                საიტზე დაბრუნება
              </Link>
            </div>
          </nav>
        </div>
      </header>

      {/* The banner used to say nothing was stored permanently. Since migration
          0006 that is false for requests — they go to Supabase — and a warning
          that is wrong is worse than no warning. It now names the one part that
          is still true: the Excel uploads write to the retired Blob store. */}
      <p className="border-b border-[#e8c98a] bg-[#fdf6e6] px-4 py-2 text-center text-[12px] font-light text-[#7a5a12]">
        ⚠︎ შიდა ინსტრუმენტი — დაცულია HTTP Basic ავტორიზაციით. შეკვეთის მოთხოვნები
        და პროდუქტები ინახება Supabase-ში; მარაგი და MTS/MTO APEX-ის ინტეგრაციას ელოდება.
      </p>

      {who.mode === "shared" && (
        <p className="border-b border-[#cfe0f5] bg-[#eff5fd] px-4 py-2 text-center text-[12px] font-light text-[#13406e]">
          ანგარიშები ჯერ არ არის — პანელი საერთო პაროლით მუშაობს და ყველა ცვლილება
          „admin"-ზე იწერება. პირველი ანგარიშის შექმნის შემდეგ შესვლა სავალდებულო გახდება:{" "}
          <Link href="/admin/staff" className="underline">თანამშრომლები</Link>
        </p>
      )}

      <main id="main" className={`${SHELL} py-8`}>
        {who.mode === "locked" ? <SignIn /> : children}
      </main>
    </div>
    </body>
    </html>
  );
}
