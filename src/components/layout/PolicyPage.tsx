import type { PolicySection } from "@/data/policies";
import { serverT } from "@/lib/locale-server";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

/** Editorial layout shared by the policy pages. */
export async function PolicyPage({
  title,
  intro,
  sections,
  banner,
}: {
  title: string;
  intro: string;
  sections: PolicySection[];
  banner?: string;
}) {
  const t = await serverT();
  return (
    <section className="pb-16">
      <div className="eh-container">
        <Breadcrumb trail={[{ label: t(title) }]} />
      </div>

      {banner && (
        <div className="eh-container mb-10">
          <img src={banner} alt="" loading="lazy" className="h-[220px] w-full object-cover lg:h-[300px]" />
        </div>
      )}

      <div className="eh-container max-w-[780px]">
        <h1 className="eh-display text-[27px] leading-9 lg:text-[36px] lg:leading-[44px]">{t(title)}</h1>
        <p className="mt-4 text-[15px] font-light leading-8 text-black/75">{t(intro)}</p>

        <div className="mt-10 divide-y divide-line border-t border-line">
          {sections.map((s) => (
            <section key={t(s.title)} className="py-7">
              <h2 className="text-[16px] font-medium">{t(s.title)}</h2>
              {s.body.map((p, i) => (
                <p key={i} className="mt-3 text-[14px] font-light leading-7 text-black/75">{t(p)}</p>
              ))}
              {s.list && (
                <ul className="mt-3 space-y-2">
                  {s.list.map((item) => (
                    <li key={item} className="flex gap-2 text-[14px] font-light leading-7 text-black/75">
                      <span className="mt-[11px] h-[4px] w-[4px] shrink-0 rounded-full bg-black/45" />
                      {t(item)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}
