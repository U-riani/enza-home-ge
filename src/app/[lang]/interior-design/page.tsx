import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";
import { SPLIT_BANNERS } from "@/data/home";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { TrustBar } from "@/components/home/TrustBar";

export const generateMetadata = metaFor({
  title: "დაგეგმე ენზას არქიტექტორებთან",
  description:
    "უფასო კონსულტაცია ენზა ჰოუმის ინტერიერის დიზაინერებთან — თქვენს სახლში ან ჩვენს სალონში.",
  path: "/interior-design",
});

const STEPS = [
  ["1. განაცხადი", "შეავსეთ მოკლე ფორმა და მიუთითეთ სივრცის ტიპი და სასურველი ბიუჯეტი."],
  ["2. შეხვედრა", "ჩვენი დიზაინერი ეწვევა თქვენს სახლს ან შეხვდებით სალონში."],
  ["3. პროექტი", "მიიღებთ 3D ვიზუალიზაციას, ავეჯის ჩამონათვალსა და ღირებულების კალკულაციას."],
  ["4. მიწოდება", "შეთანხმების შემდეგ ჩვენ ვუზრუნველყოფთ მიწოდებას და აწყობას."],
];

export default async function InteriorDesignPage() {
  const t = await serverT();
  const b = SPLIT_BANNERS.architects;
  return (
    <section className="pb-16">
      <div className="eh-container">
        <Breadcrumb trail={[{ label: t("დაგეგმე ენზას არქიტექტორებთან") }]} />
      </div>

      <div className="eh-container grid items-center gap-10 pb-12 lg:grid-cols-2">
        <img src={b.image} alt={t(b.imageAlt)} className="h-auto w-full object-cover" />
        <div>
          <h1 className="eh-display text-[27px] leading-9 lg:text-[36px] lg:leading-[44px]">
            {t(b.title)}
          </h1>
          <p className="mt-4 text-[15px] font-light leading-7 text-black/75">{t(b.body?.[0] ?? "")}</p>

          <form className="mt-8 grid gap-3 sm:grid-cols-2">
            <input
              placeholder={t("სახელი და გვარი")}
              className="h-11 border border-line-strong px-3 text-[13px] outline-none focus:border-black"
            />
            <input
              placeholder={t("ტელეფონი")}
              className="h-11 border border-line-strong px-3 text-[13px] outline-none focus:border-black"
            />
            <input
              placeholder={t("ელფოსტა")}
              type="email"
              className="h-11 border border-line-strong px-3 text-[13px] outline-none focus:border-black sm:col-span-2"
            />
            <select className="h-11 border border-line-strong px-3 text-[13px] outline-none sm:col-span-2">
              <option>{t("სივრცის ტიპი — აირჩიეთ")}</option>
              <option>{t("მისაღები")}</option>
              <option>{t("საძინებელი")}</option>
              <option>{t("სასადილო")}</option>
              <option>{t("ახალგაზრდული ოთახი")}</option>
              <option>{t("მთლიანი ბინა")}</option>
            </select>
            <button type="button" className="eh-btn eh-btn--filled sm:col-span-2" disabled>
              {t("კონსულტაციის დაჯავშნა")}
            </button>
            <p className="text-[11px] font-light text-black/55 sm:col-span-2">
              {t("დემო ვერსია — ფორმა ჯერ არ იგზავნება.")}
            </p>
          </form>
        </div>
      </div>

      <div className="bg-surface py-12">
        <div className="eh-container grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([step, detail]) => (
            <div key={step}>
              <h2 className="text-[14px] font-semibold">{t(step)}</h2>
              <p className="mt-2 text-[13px] font-light leading-6 text-black/70">{t(detail)}</p>
            </div>
          ))}
        </div>
      </div>

      <TrustBar />
    </section>
  );
}
