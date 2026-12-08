"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useState } from "react";
import { paymentMethods } from "@/lib/payment-methods";
import { usePaymentAvailability } from "@/lib/SiteConfigProvider";
import { FOOTER_COLUMNS } from "@/data/site";
import { useCategoryTree } from "@/lib/CatalogueProvider";
import { categoryColumn, liveColumns } from "@/lib/category-links";
import { useT } from "@/lib/LocaleProvider";
import { Logo } from "@/components/ui/Logo";
import {
  ChevronDown, FacebookIcon, InstagramIcon, LinkedinIcon, PinterestIcon, YoutubeIcon,
} from "@/components/ui/Icons";

const SOCIALS = [
  { label: "Instagram", href: "https://www.instagram.com/", Icon: InstagramIcon },
  { label: "Facebook", href: "https://www.facebook.com/", Icon: FacebookIcon },
  { label: "YouTube", href: "https://www.youtube.com/", Icon: YoutubeIcon },
  { label: "Pinterest", href: "https://www.pinterest.com/", Icon: PinterestIcon },
  { label: "LinkedIn", href: "https://www.linkedin.com/", Icon: LinkedinIcon },
];

// what the shop can actually take — see `lib/payment-methods.ts` for why this
// is not a list of card logos any more

/**
 * Footer — measured on the reference at 1440:
 *   footer      padding 48px 0 0, #1f1f1f
 *   container   padding 0 81px 64px
 *   middle      1278 wide, 694 tall: a 695px menu block beside a 482px column
 *   menu        six 229px columns in a 3x2 grid, 12px/400 uppercase titles
 *   copyright   a full-bleed 80px bar on #121212
 * The newsletter block is `footer-mobile` on the reference — it is not part of
 * the desktop footer, so it is shown here below lg only.
 */
/**
 * The column the shop fills in, and its first link.
 *
 * Georgian at module scope and translated where it is rendered — `t(col.title)`
 * and `t(l.label)` below — exactly as every hand-written column already is.
 */
const LIVE_COLUMN = {
  title: "პოპულარული კატეგორიები",
  all: "ყველა პროდუქტი",
};

export function Footer() {
  const t = useT();
  const [sent, setSent] = useState(false);
  const [openCol, setOpenCol] = useState<string | null>(null);
  // told by the server; a client component cannot see PAYMENT_PROVIDER
  const payment = usePaymentAvailability();

  /**
   * The link columns, measured against the shop that exists.
   *
   * 🔴 `FOOTER_COLUMNS` IS A LITERAL AND THE CATEGORIES MOVED ON WITHOUT IT.
   * On production it offered twelve listings the shop no longer has — the
   * whole `extra` branch, `dining/tv-units`, `dining/dining-sets` — seven of
   * them linked from the home page and every one answering 404, while the
   * twenty-nine the owner created in the panel appeared nowhere. The editorial
   * columns stay exactly as written; only the category links are checked, and
   * the last column is now built from the tree itself so a category created
   * today is linked today.
   */
  const tree = useCategoryTree();
  const columns = [
    // by title, not by position: a reordered `FOOTER_COLUMNS` must not drop
    // whichever column happens to be last
    ...liveColumns(FOOTER_COLUMNS.filter((c) => c.title !== LIVE_COLUMN.title), tree),
    categoryColumn(LIVE_COLUMN.title, LIVE_COLUMN.all, tree),
  ];

  return (
    <footer className="bg-ink-soft pt-12 text-white">
      <div className="eh-container pb-10 lg:pb-16">
        {/* newsletter — mobile only, as on the reference */}
        <div className="grid gap-6 border-b border-white/10 pb-10 md:grid-cols-[1fr_minmax(0,520px)] md:items-center lg:hidden">
          <p className="text-[14px] font-light text-white/85">
            {t("სიახლეების გასაგებად გამოიწერეთ ჩვენი ელფოსტის ბიულეტენი.")}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSent(true);
            }}
          >
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="email"
                required
                aria-label={t("ელფოსტის მისამართი")}
                placeholder={t("შეიყვანეთ ელფოსტის მისამართი*")}
                className="h-11 flex-1 border border-white/25 bg-transparent px-4 text-[13px] font-light text-white outline-none placeholder:text-white/40 focus:border-white"
              />
              <button
                type="submit"
                className="h-11 border border-white px-7 text-[12px] font-semibold uppercase tracking-[0.05em] transition-colors hover:bg-white hover:text-black"
              >
                {sent ? t("გმადლობთ!") : t("გამოწერა")}
              </button>
            </div>
            <label className="mt-3 flex items-start gap-2 text-[12px] font-light text-white/60">
              <input type="checkbox" defaultChecked className="mt-[3px] accent-white" />
              <span>
                {t("ვეთანხმები")}{" "}
                <Link href="/support/privacy" className="underline underline-offset-2">
                  {t("კონფიდენციალურობის პოლიტიკას")}
                </Link>
                .
              </span>
            </label>
          </form>
        </div>

        <div className="lg:flex lg:justify-between">
          {/* six link columns, 3 per row */}
          <div className="grid gap-x-1 py-10 md:grid-cols-3 lg:w-[695px] lg:gap-y-[15px] lg:pb-[15px] lg:pt-8">
            {columns.map((col) => {
              const open = openCol === col.title;
              return (
                <div key={t(col.title)} className="border-b border-white/10 md:border-0 lg:w-[229px]">
                  <button
                    className="flex w-full items-center justify-between py-3 text-left md:pointer-events-none md:py-0"
                    onClick={() => setOpenCol(open ? null : col.title)}
                    aria-expanded={open}
                  >
                    <span className="text-[12px] font-medium uppercase leading-5 tracking-[0.02em]">
                      {t(col.title)}
                    </span>
                    <ChevronDown
                      size={18}
                      className={`text-white/60 transition-transform md:hidden ${open ? "rotate-180" : ""}`}
                    />
                  </button>
                  <ul
                    className={`space-y-2 overflow-hidden md:mt-6 md:block ${
                      open ? "pb-4" : "hidden"
                    }`}
                  >
                    {col.links.map((l) => (
                      <li key={l.href + l.label} className="leading-5">
                        <Link
                          href={l.href}
                          className="block text-[12px] font-light leading-5 text-surface-2/85 transition-colors hover:text-white"
                        >
                          {t(l.label)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

          {/* right column — the reference's `footer-right` */}
          <div className="flex flex-col gap-8 border-t border-white/10 py-9 lg:w-[482px] lg:border-0 lg:py-0 lg:pt-8">
            <div>
              <p className="text-[12px] font-medium uppercase tracking-[0.02em]">{t("გამოგვყევით")}</p>
              <ul className="mt-4 flex flex-wrap items-center gap-3">
                {SOCIALS.map(({ label, href, Icon }) => (
                  <li key={label}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label={label}
                      className="flex h-9 w-9 items-center justify-center border border-white/25 transition-colors hover:border-white"
                    >
                      <Icon size={18} />
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="text-[12px] font-medium uppercase tracking-[0.02em]">{t("დაგვიკავშირდით")}</p>
              <ul className="mt-4 space-y-[10px] text-[12px] font-light text-surface-2/85">
                <li><Link href="/contact" className="hover:text-white">{t("საკონტაქტო ფორმა")}</Link></li>
                <li><Link href="/stores" className="hover:text-white">{t("მაღაზიები საქართველოში")}</Link></li>
                <li><Link href="/support/faq" className="hover:text-white">{t("ხშირად დასმული კითხვები")}</Link></li>
              </ul>
            </div>

            <div>
              <p className="text-[12px] font-medium uppercase tracking-[0.02em]">{t("გადახდის მეთოდები")}</p>
              <ul className="mt-4 flex flex-wrap items-center gap-2">
                {paymentMethods(payment).map((m) => (
                  <li
                    key={t(m.id)}
                    className="flex h-7 items-center border border-white/20 px-2 text-[10px] font-medium tracking-[0.02em] text-white/70"
                  >
                    {t(m.label)}
                  </li>
                ))}
              </ul>
            </div>

            <Link href="/" aria-label={t("ენზა ჰოუმ საქართველო")} className="mt-auto">
              <Logo variant="light" className="h-[22px] w-auto" />
            </Link>
          </div>
        </div>
      </div>

      {/* full-bleed copyright bar */}
      <div className="bg-[#121212]">
        <div className="eh-container flex flex-col gap-2 py-6 text-[12px] font-light text-white/50 md:flex-row md:items-center md:justify-between lg:h-20 lg:py-0">
          <p>© {new Date().getFullYear()} {t("ენზა ჰოუმ საქართველო")}. {t("ყველა უფლება დაცულია.")}</p>
          <div className="flex flex-wrap gap-4">
            <Link href="/delivery-policy" className="hover:text-white">{t("მიწოდება")}</Link>
            <Link href="/return-policy" className="hover:text-white">{t("დაბრუნება")}</Link>
            <Link href="/contact" className="hover:text-white">{t("კონტაქტი")}</Link>
            <Link href="/support/privacy" className="hover:text-white">{t("კონფიდენციალურობა")}</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
