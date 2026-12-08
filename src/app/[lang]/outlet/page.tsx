import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";
import { queryListing, type ListingSource } from "@/lib/listing";
import { ListingView } from "@/components/product/ListingView";
import { SeedStock } from "@/components/product/SeedStock";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { TrustBar } from "@/components/home/TrustBar";

export const generateMetadata = metaFor({
  title: "აუთლეტი — ფასდაკლებული მოდელები",
  description:
    "ენზა ჰოუმის აუთლეტი: შერჩეული მოდელები ფასდაკლებით. ზომები, მასალები და მარაგის სტატუსი თითოეულ პროდუქტზე.",
  path: "/outlet",
});

export default async function OutletPage() {
  const t = await serverT();
  /**
   * Real discounts only. A product appears here strictly because a PUBLISHED
   * pricing version gives it an old price above its current one. There is no
   * catalogue fallback: an unpriced product has no discount to advertise, so
   * before the owner publishes a price list this page is legitimately empty
   * rather than filled with unconfirmed savings.
   *
   * Selecting on price means scanning the catalogue rather than filtering in
   * SQL. The page is prerendered and catalogue reads are cached for an hour, so
   * the scan happens at build and at most once an hour afterwards.
   */
  const source: ListingSource = { kind: "outlet" };
  const first = await queryListing(source);

  // §12, §17: the first page of cards is prerendered, so its quantities come
  // from the ERP and not from the Excel snapshot. Later pages are fetched by
  // `ListingView` and ask for their own figures.

  return (
    <SeedStock skus={first.items.map((p) => p.sku)}>
      <section className="eh-container">
        <Breadcrumb trail={[{ label: t("აუთლეტი") }]} />
        {/**
          * The same reduction the category listing had (owner's request,
          * 2026-12-02): the breadcrumb above already says „აუთლეტი", and the
          * toolbar below already counts the products — so a 120px centred
          * block repeating both was a third bar carrying nothing of its own.
          * The `h1` stays; its size, its centring and the repeated count go.
          */}
        <h1 className="eh-display pb-4 pt-1 text-[20px] leading-7 lg:text-[22px] lg:leading-8">
          {t("აუთლეტი")}
        </h1>
        <ListingView source={source} initial={first} />
      </section>

      <section className="bg-surface py-12">
        <div className="eh-container max-w-[860px]">
          <h2 className="eh-display mb-4 text-[21px] leading-7">{t("ფასდაკლებული მოდელები")}</h2>
          <p className="text-[14px] font-light leading-7 text-black/70">
            {t("აუთლეტში ხვდება მოდელები, რომლებზეც მოქმედი ფასდაკლებაა. ფასდაკლების პროცენტი")}
            {t("და ძველი ფასი მითითებულია თითოეულ ბარათზე. მარაგი შეზღუდულია — ხელმისაწვდომობა")}
            {t("იხილეთ პროდუქტის გვერდზე.")}
          </p>
        </div>
      </section>

      <TrustBar />
    </SeedStock>
  );
}
