"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useT } from "@/lib/LocaleProvider";
import { useStore } from "@/lib/store";
import { ProductCard } from "@/components/product/ProductCard";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export default function WishlistPage() {
  const t = useT();
  const { wishlistProducts, ready } = useStore();

  return (
    <section className="eh-container pb-16">
      <Breadcrumb trail={[{ label: t("რჩეულები") }]} />
      <h1 className="eh-display pb-8 text-[27px] leading-9 lg:text-[36px]">{t("რჩეულები")}</h1>

      {!ready ? (
        <div className="py-24 text-center text-[14px] font-light text-black/55">{t("იტვირთება…")}</div>
      ) : wishlistProducts.length === 0 ? (
        <div className="border border-line py-24 text-center">
          <p className="text-[16px] font-light text-black/70">{t("რჩეულების სია ცარიელია.")}</p>
          <p className="mt-2 text-[13px] font-light text-black/55">
            {t("მოგწონთ პროდუქტი? დააჭირეთ გულის ნიშანს და აქ შეინახება.")}
          </p>
          <Link href="/products/soft" className="eh-btn eh-btn--filled mt-6">
            {t("კოლექციების ნახვა")}
          </Link>
        </div>
      ) : (
        <>
          <p className="pb-5 text-[12px] font-light text-black/55">
            {wishlistProducts.length} {t("პროდუქტი")}
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4">
            {wishlistProducts.map((p) => (
              <ProductCard key={t(p.id)} product={p} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
