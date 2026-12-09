import type { Metadata } from "next";
import Link from "next/link";
import "../globals.css";
import { BODY_FONT, FONT_VARIABLES } from "@/lib/fonts";
import { DEFAULT_LOCALE, HTML_LANG } from "@/lib/locale";
import { ROLE_LABEL } from "@/lib/admin-roles";
import { adminNavigation } from "@/lib/admin-navigation";
import { AdminNavigation } from "@/components/admin/AdminNavigation";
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
 * Access requires an active staff account. The storefront never links here.
 */
const SHELL = "mx-auto w-full max-w-[1760px] px-4 lg:px-8";
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const who = await identity();
  if (who.mode === "locked") {
    return (
      <html lang={HTML_LANG[DEFAULT_LOCALE]} className={FONT_VARIABLES}>
        <body style={{ fontFamily: BODY_FONT }}>
          <main id="main" className="min-h-screen bg-surface flex items-center justify-center p-4">
            <SignIn />
          </main>
        </body>
      </html>
    );
  }
  const groups = adminNavigation(who.role);

  return (
    <html lang={HTML_LANG[DEFAULT_LOCALE]} className={FONT_VARIABLES}>
    <body style={{ fontFamily: BODY_FONT }}>
    <div className="min-h-screen bg-surface">
      <header className="relative z-30 border-b border-line bg-white">
        <div className={SHELL}>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line py-3">
            <div>
              <p className="text-[13px] font-semibold uppercase tracking-[0.06em]">
                ენზა ჰოუმი — მონაცემთა მართვა
              </p>
              <p className="mt-0.5 text-[11px] font-light text-black/55">
                შიდა ინსტრუმენტი — არ არის საჯარო საიტის ნაწილი
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
              <div className="flex items-center gap-2">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface text-black/70">
                  <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="8" r="3.5" />
                    <path d="M4.5 20v-1a7.5 7.5 0 0 1 15 0v1" />
                  </svg>
                </span>
                <div className="min-w-0">
                  <p className="break-words font-medium">{who.staff.full_name}</p>
                  <p className="text-[11px] text-black/55">{ROLE_LABEL[who.role]}</p>
                </div>
              </div>
              <SignOut label="გასვლა" />
              <Link href="/" className="text-black/70 transition-colors hover:text-enza-blue-deep">
                საიტზე დაბრუნება
              </Link>
            </div>
          </div>
          <AdminNavigation groups={groups} />
        </div>
      </header>

      {/* The banner used to say nothing was stored permanently. Since migration
          0006 that is false for requests — they go to Supabase — and a warning
          that is wrong is worse than no warning. It now names the one part that
          is still true: the Excel uploads write to the retired Blob store. */}
      <p className="border-b border-[#e8c98a] bg-[#fdf6e6] px-4 py-2 text-center text-[12px] font-light text-[#7a5a12]">
        ⚠︎ შიდა ინსტრუმენტი — დაცულია თანამშრომლის ანგარიშით. შეკვეთის მოთხოვნები
        და პროდუქტები ინახება Supabase-ში; მარაგი და MTS/MTO APEX-ის ინტეგრაციას ელოდება.
      </p>

      <main id="main" className={`${SHELL} py-8`}>
        {children}
      </main>
    </div>
    </body>
    </html>
  );
}
