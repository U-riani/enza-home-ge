"use client";

import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/LocaleProvider";
import { paymentTabRows } from "@/lib/payment-methods";

import { useState } from "react";
import {
  usePromotion, promotionFigure, useSiteConfig, usePaymentAvailability,
} from "@/lib/SiteConfigProvider";

const TABS = [
  {
    id: "campaigns",
    label: "კამპანიები",
    /** filled at render from the database; see `campaignBody` below */
    body: [] as [string, string][],
  },
  {
    id: "payment",
    label: "გადახდის მეთოდები",
    /**
     * Filled at render from `SiteConfig` — see `paymentBody` below. It used to
     * be computed here, in a module constant, which meant it was decided once
     * when the bundle loaded and from an environment the browser cannot read.
     */
    body: [] as [string, string][],
  },
  {
    id: "delivery",
    label: "მიწოდება და დაბრუნება",
    body: [
      ["მიწოდების ვადა", "მარაგში არსებული პროდუქცია იგზავნება 3–7 სამუშაო დღეში; ინდივიდუალური შეკვეთა — 20–30 დღეში."],
      ["აწყობა", "აწყობა შედის მიწოდების სერვისში კორპუსული ავეჯისთვის."],
      ["დაბრუნება", "პროდუქციის დაბრუნება შესაძლებელია მიღებიდან 14 დღის განმავლობაში, თუ ის არ იყო გამოყენებული და შენარჩუნებულია სასაქონლო სახე."],
    ] as [string, string][],
  },
];

export function ProductTabs() {
  const t = useT();
  const [active, setActive] = useState(TABS[0].id);
  const promo = usePromotion("product");
  const { delivery } = useSiteConfig();
  // every hook at the top: this file is one early return away from the
  // „hook after a conditional" bug the dialogs already paid for
  const paymentBody = paymentTabRows(usePaymentAvailability());

  /**
   * The campaign tab is built from the configured promotion and the delivery
   * setting (§6). It used to quote "100 ₾" and "2000 ₾" as sentences in this
   * file, which meant a campaign change needed a deploy — and left the page
   * claiming the old figure until someone remembered this tab existed.
   */
  const campaignBody: [string, string][] = [];
  if (promo) {
    campaignBody.push([
      promo.title,
      `${promo.body ?? ""} ${t("ფასდაკლება")}: ${promotionFigure(promo)}.`.trim(),
    ]);
  }
  campaignBody.push([
    t("უფასო მიწოდება"),
    `${formatNumber(delivery.freeOver)} ${t("₾-ზე მეტი შენაძენის შემთხვევაში მიწოდება და")} ` +
      t("აწყობა მთელი საქართველოს მასშტაბით უფასოა."),
  ]);

  const tab = TABS.find((item) => item.id === active)!;
  const body =
    tab.id === "campaigns" ? campaignBody : tab.id === "payment" ? paymentBody : tab.body;

  return (
    <section className="border-t border-line py-10 lg:py-14">
      <div className="eh-container">
        <div className="eh-scrollbar-none flex gap-6 overflow-x-auto border-b border-line">
          {TABS.map((tab) => (
            <button
              key={t(tab.id)}
              onClick={() => setActive(tab.id)}
              aria-current={active === tab.id}
              className={`shrink-0 whitespace-nowrap border-b-2 pb-3 text-[12px] font-semibold uppercase tracking-[0.04em] transition-colors ${
                active === tab.id ? "border-black text-black" : "border-transparent text-black/55 hover:text-black"
              }`}
            >
              {t(tab.label)}
            </button>
          ))}
        </div>

        <div className="grid gap-6 pt-7 md:grid-cols-3">
          {body.map(([title, text]) => (
            <div key={title}>
              <h3 className="text-[13px] font-semibold uppercase tracking-[0.03em]">{t(title)}</h3>
              <p className="mt-2 text-[13px] font-light leading-6 text-black/70">{t(text)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
