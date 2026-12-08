import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { serverT } from "@/lib/locale-server";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

/**
 * Flat page shell — banner image, left side menu, content column.
 * Mirrors `.flatpage` on the reference (about, careers, support pages).
 */
export async function FlatPage({
  banner,
  title,
  menu,
  activeHref,
  trail,
  children,
}: {
  banner?: string;
  title: string;
  menu: { label: string; href: string }[];
  activeHref: string;
  trail: { label: string; href?: string }[];
  children: React.ReactNode;
}) {
  const t = await serverT();
  return (
    <section className="pb-16">
      <div className="eh-container">
        <Breadcrumb trail={trail} />
      </div>

      {banner && (
        <div className="eh-container mb-8">
          <img src={banner} alt="" className="h-auto max-h-[260px] w-full object-cover" />
        </div>
      )}

      <div className="eh-container grid gap-10 lg:grid-cols-[240px_1fr]">
        <nav aria-label={t("გვერდის ნავიგაცია")}>
          <ul className="border-t border-line">
            {menu.map((m) => (
              <li key={m.href} className="border-b border-line">
                <Link
                  href={m.href}
                  aria-current={m.href === activeHref ? "page" : undefined}
                  className={`block py-3 text-[13px] transition-colors ${
                    m.href === activeHref
                      ? "font-semibold text-enza-blue-deep"
                      : "font-light hover:text-black"
                  }`}
                >
                  {t(m.label)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h1 className="eh-display mb-6 text-[27px] leading-9 lg:text-[34px]">{title}</h1>
          {children}
        </div>
      </div>
    </section>
  );
}
