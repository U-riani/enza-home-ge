import { TRUST_ITEMS } from "@/data/home";
import { serverT } from "@/lib/locale-server";
import { LockIcon, ShieldIcon, TruckIcon } from "@/components/ui/Icons";

const ICONS = { shield: ShieldIcon, truck: TruckIcon, lock: LockIcon };

/**
 * Three-up guarantee row — `home-information` on the reference, measured at
 * 1440: a full-width flex row, `space-around`, padding 75px 0, with each item
 * a centred column of a 36px icon, a 10px gap and a 14px/400 title. The
 * supporting sentence is in the markup but `display: none`, exactly as on the
 * reference; the section carries no background and no rules.
 * 75 + 36 + 10 + 20 + 75 = 216.
 */
export async function TrustBar() {
  const t = await serverT();
  return (
    <section aria-label={t("ჩვენი გარანტიები")}>
      <div className="flex flex-wrap justify-around gap-y-12 px-4 py-10 lg:px-0 lg:py-[75px]">
        {TRUST_ITEMS.map((item) => {
          const Icon = ICONS[item.icon as keyof typeof ICONS];
          return (
            <div key={t(item.title)} className="flex flex-col items-center gap-[10px] text-center">
              <span className="flex h-9 items-center justify-center">
                <Icon size={30} className="text-black/70" />
              </span>
              <h3 className="text-[14px] font-normal leading-5">{t(item.title)}</h3>
              <p className="hidden">{t(item.text)}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
