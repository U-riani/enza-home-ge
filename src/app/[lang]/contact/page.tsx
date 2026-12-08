"use client";

import { useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { CONTACT } from "@/data/policies";
import { STORES } from "@/data/site";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ClockIcon, PhoneIcon, PinIcon } from "@/components/ui/Icons";

export default function ContactPage() {
  const t = useT();
  const [sent, setSent] = useState(false);
  const { store, placeholders, socials, subjects } = CONTACT;
  const map = STORES[0];

  return (
    <section className="eh-container pb-16">
      <Breadcrumb trail={[{ label: t("კონტაქტი") }]} />
      <h1 className="eh-display pb-3 text-[27px] leading-9 lg:text-[36px] lg:leading-[44px]">
        {t("კონტაქტი")}
      </h1>
      <p className="max-w-[640px] pb-10 text-[15px] font-light leading-8 text-black/75">
        {t("დაგვიკავშირდით პროდუქციის, შეკვეთის ან მიწოდების შესახებ — გიპასუხებთ სამუშაო")}
        {t("დღის განმავლობაში.")}
      </p>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        {/* ---------------- details ---------------- */}
        <div>
          <div className="border border-line p-6">
            <h2 className="text-[14px] font-semibold uppercase tracking-[0.04em]">{t(store.name)}</h2>
            <p className="mt-4 flex items-start gap-2 text-[13px] font-light text-black/75">
              <PinIcon size={16} className="mt-[3px] shrink-0" />
              {t(store.address)}
            </p>
            <p className="mt-2 flex items-center gap-2 text-[13px] font-light text-black/75">
              <PhoneIcon size={16} className="shrink-0" />
              <a href={`tel:${store.phone.replace(/[^\d+]/g, "")}`} className="hover:text-enza-blue-deep">
                {t(store.phone)}
              </a>
            </p>
            <p className="mt-2 flex items-center gap-2 text-[13px] font-light text-black/75">
              <ClockIcon size={16} className="shrink-0" />
              {t(store.hours)}
            </p>
            <p className="mt-4 border-t border-line pt-4 text-[13px] font-light italic text-black/55">
              {t(placeholders.email)}
            </p>
            <p className="mt-1 text-[12px] font-light italic text-black/55">
              {t(placeholders.legalName)}
            </p>
          </div>

          <div className="mt-4 flex gap-2">
            {socials.map((s) => (
              <a
                key={t(s.label)}
                href={s.href}
                target="_blank"
                rel="noreferrer noopener"
                className="border border-line-strong px-4 py-2 text-[12px] font-light transition-colors hover:border-black"
              >
                {t(s.label)}
              </a>
            ))}
          </div>

          <div className="mt-4 h-[260px] border border-line">
            <iframe
              title={`${t("რუკა")} — ${t(store.name)}`}
              className="h-full w-full"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${map.lng - 0.02}%2C${map.lat - 0.012}%2C${map.lng + 0.02}%2C${map.lat + 0.012}&layer=mapnik&marker=${map.lat}%2C${map.lng}`}
            />
          </div>
        </div>

        {/* ---------------- form ---------------- */}
        <div className="border border-line p-6 lg:p-8">
          {sent ? (
            <div className="py-16 text-center">
              <p className="eh-display text-[22px] leading-8">{t("შეტყობინება მიღებულია")}</p>
              <p className="mt-3 text-[13px] font-light text-black/70">
                {t("გმადლობთ — დაგიკავშირდებით უახლოეს სამუშაო დღეს.")}
              </p>
              <p className="mt-4 text-[11px] font-light text-black/55">
                {t("დემო ვერსია — ფორმა ჯერ არ იგზავნება სერვერზე.")}
              </p>
              <button onClick={() => setSent(false)} className="eh-btn eh-btn--outlined mt-6">
                {t("ახალი შეტყობინება")}
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSent(true);
              }}
              className="grid gap-4 sm:grid-cols-2"
            >
              <Field label={t("სახელი და გვარი*")}>
                <input required className="h-11 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black" />
              </Field>
              <Field label={t("ტელეფონი*")}>
                <input required inputMode="tel" placeholder="+995 5XX XX XX XX" className="h-11 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black" />
              </Field>
              <Field label={t("ელფოსტა")}>
                <input type="email" className="h-11 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black" />
              </Field>
              <Field label={t("თემა")}>
                <select className="h-11 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black">
                  {subjects.map((s) => (
                    <option key={s}>{t(s)}</option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label={t("შეტყობინება*")}>
                  <textarea required rows={6} className="w-full border border-line-strong px-3 py-2 text-[13px] outline-none focus:border-black" />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="eh-btn eh-btn--filled w-full sm:w-auto">
                  {t("გაგზავნა")}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium">{label}</span>
      {children}
    </label>
  );
}
