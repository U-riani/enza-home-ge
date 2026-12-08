import { HeroSlider } from "@/components/home/HeroSlider";
import { serverT } from "@/lib/locale-server";
import { SplitBanner } from "@/components/home/SplitBanner";
import { DualSlider } from "@/components/home/DualSlider";
import { ProductRail } from "@/components/home/ProductRail";
import { SeedStock } from "@/components/product/SeedStock";
import { FeaturedProductSlider } from "@/components/home/FeaturedProductSlider";
import { TrustBar } from "@/components/home/TrustBar";
import { DecorationSuggestions } from "@/components/home/DecorationSuggestions";
import { InWorld } from "@/components/home/InWorld";
import { SPLIT_BANNERS } from "@/data/home";
import { forListing, getFlagged, getProductsBySkus } from "@/lib/catalogue";
import { availabilityFor, orderableSkus } from "@/lib/availability";


/**
 * Homepage. Section order mirrors the reference homepage 1:1:
 * hero → editorial banner (hotspot) → philosophy → comfort → architects →
 * dual slider → best sellers → sleep → trust bar → new-member → new arrivals →
 * awards → picked-for-you → decoration → in-world → footer.
 */
export default async function HomePage() {
  const t = await serverT();
  // three narrow reads: the rails need 12 products each, not the catalogue
  const [featured, fresh, orderableRows] = await Promise.all([
    getFlagged("is_featured", 12),
    getFlagged("is_new", 12),
    // Third rail: products the owner's data confirms can actually be ordered,
    // shortest lead time first. It used to filter on `in-stock`, but physical
    // stock now comes from a weekly file that has not arrived yet, so that
    // selector was empty and the rail disappeared. Orderability is the fact we
    // do have. The SKUs come from the local stock snapshots; only those
    // products are then read from the catalogue.
    getProductsBySkus(orderableSkus(12)),
  ]);
  const bestSellers = forListing(featured);
  const newArrivals = forListing(fresh);
  const orderable = forListing(
    orderableRows.filter((p) => availabilityFor(p.sku).canOrder).slice(0, 12),
  );

  // §12, §17: the rails print quantities, so they get the ERP's figure in the
  // HTML rather than the Excel snapshot's
  const skus = [...bestSellers, ...newArrivals, ...orderable].map((p) => p.sku);

  return (
    <SeedStock skus={skus}>
      {/* The reference carries its homepage H1 off-screen too — the hero is
          artwork, so the document heading is set here for SEO/AT. */}
      <h1 className="sr-only">
        {t("ენზა ჰოუმი საქართველო — ავეჯი, მატრასი, ხალიჩა და სახლის ტექსტილი")}
      </h1>
      <HeroSlider />
      <SplitBanner banner={SPLIT_BANNERS.emoticon} />
      <SplitBanner banner={SPLIT_BANNERS.philosophy} />
      <SplitBanner banner={SPLIT_BANNERS.comfort} />
      <SplitBanner banner={SPLIT_BANNERS.architects} />
      <DualSlider />
      <ProductRail
        title={t("ყველაზე გაყიდვადი")}
        products={bestSellers}
      />
      <SplitBanner banner={SPLIT_BANNERS.sleep} />
      <TrustBar />
      <SplitBanner banner={SPLIT_BANNERS.newMember} />
      <FeaturedProductSlider
        title={t("ახალი პროდუქტი")}
        subtitle={t("ახლად შემოსული მოდელები ნახეთ?")}
        products={newArrivals}
      />
      <SplitBanner banner={SPLIT_BANNERS.awards} />
      <ProductRail
        title={t("თქვენთვის შერჩეული")}
        products={orderable}
      />
      <DecorationSuggestions />
      <InWorld />
    </SeedStock>
  );
}
