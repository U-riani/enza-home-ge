"use client";

import { useMemo, useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { STORES, STORE_CITIES } from "@/data/site";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ClockIcon, PhoneIcon, PinIcon, SearchIcon } from "@/components/ui/Icons";
import { SITE_URL } from "@/lib/site-url";
import { breadcrumbLd, graph, storeLd } from "@/lib/structured-data";

export default function StoresPage() {
  const t = useT();
  const [city, setCity] = useState(STORE_CITIES[0]);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(STORES[0].id);

  const list = useMemo(
    () =>
      STORES.filter(
        (s) =>
          (city === STORE_CITIES[0] || s.city === city) &&
          (q.trim() === "" ||
            `${t(s.name)} ${t(s.city)} ${t(s.address)}`.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [city, q],
  );

  const selected = STORES.find((s) => s.id === active) ?? list[0];

  /**
   * The branches, for local search.
   *
   * Only the real one: `storeLd` refuses a placeholder, and two of the three
   * rows here are slots whose address, phone and hours all read
   * „დასაზუსტებელია" until the franchise fills them in. This is computed from
   * a constant, so it is identical on the server and in the browser.
   */
  const jsonLd = graph(
    ...STORES.map((s) => storeLd(SITE_URL, s)),
    breadcrumbLd(SITE_URL, [{ label: t("მაღაზიები") }]),
  );

  return (
    <section className="eh-container pb-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Breadcrumb trail={[{ label: t("მაღაზიები") }]} />
      <h1 className="eh-display pb-6 text-[27px] leading-9 lg:text-[36px]">{t("ჩვენი მაღაზიები")}</h1>

      <form
        onSubmit={(e) => e.preventDefault()}
        className="mb-8 grid gap-3 border border-line p-4 sm:grid-cols-[200px_1fr_auto]"
      >
        <label className="sr-only" htmlFor="city">{t("ქალაქი")}</label>
        <select
          id="city"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="h-11 border border-line-strong bg-white px-3 text-[13px] outline-none"
        >
          {STORE_CITIES.map((c) => (
            <option key={c} value={c}>{t(c)}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="q">{t("ძებნა")}</label>
        <input
          id="q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("მაღაზიის ან მისამართის ძებნა")}
          className="h-11 border border-line-strong px-3 text-[13px] outline-none placeholder:text-black/55"
        />
        <button type="submit" className="eh-btn eh-btn--filled h-11">
          <SearchIcon size={16} /> {t("მაღაზიის პოვნა")}
        </button>
      </form>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,400px)_1fr]">
        <div>
          {list.length === 0 ? (
            <p className="border border-line py-16 text-center text-[14px] font-light text-black/60">
              {t("ამ ფილტრით მაღაზია ვერ მოიძებნა.")}
            </p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {list.map((s) => (
                <li key={t(s.id)}>
                  <button
                    onClick={() => setActive(s.id)}
                    className={`w-full px-4 py-5 text-left transition-colors ${
                      s.id === active ? "bg-surface" : "hover:bg-surface/60"
                    }`}
                  >
                    <p className="text-[13px] font-semibold uppercase tracking-[0.02em]">{t(s.name)}</p>
                    <p className="mt-2 flex items-start gap-2 text-[12px] font-light text-black/70">
                      <PinIcon size={15} className="mt-[2px] shrink-0" />
                      <span className={s.placeholder ? "italic text-black/55" : ""}>{t(s.address)}</span>
                    </p>
                    <p className="mt-1 flex items-center gap-2 text-[12px] font-light text-black/70">
                      <PhoneIcon size={15} className="shrink-0" />
                      <span className={s.placeholder ? "italic text-black/55" : ""}>{t(s.phone)}</span>
                    </p>
                    <p className="mt-1 flex items-center gap-2 text-[12px] font-light text-black/70">
                      <ClockIcon size={15} className="shrink-0" />
                      <span className={s.placeholder ? "italic text-black/55" : ""}>{t(s.hours)}</span>
                    </p>
                    {s.placeholder && (
                      <p className="mt-2 inline-block bg-line px-2 py-[2px] text-[10px] uppercase tracking-[0.04em] text-black/60">
                        {t("მონაცემები დასაზუსტებელია")}
                      </p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="min-h-[420px] border border-line">
          {selected && (
            <iframe
              key={t(selected.id)}
              title={`${t("რუკა")} — ${t(selected.name)}`}
              className="h-full min-h-[420px] w-full"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${selected.lng - 0.02}%2C${selected.lat - 0.012}%2C${selected.lng + 0.02}%2C${selected.lat + 0.012}&layer=mapnik&marker=${selected.lat}%2C${selected.lng}`}
            />
          )}
        </div>
      </div>

      <p className="mt-6 text-[11px] font-light leading-5 text-black/55">
        {t("თბილისის სალონის მისამართი და ტელეფონი აღებულია Enza Home-ის ოფიციალური მაღაზიების")}
        {t("სიიდან. ბათუმისა და ქუთაისის ჩანაწერები დროებითი ადგილებია — რეალურ მონაცემებს")}
        {t("ადგილობრივი წარმომადგენლობა შეავსებს.")}
      </p>
    </section>
  );
}
