import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { searchCategories } from "@/lib/catalog";
import { categoryTree } from "@/lib/taxonomy";
import { queryListing, type ListingSource } from "@/lib/listing";
import { ListingView } from "@/components/product/ListingView";
import { SeedStock } from "@/components/product/SeedStock";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { formatNumber } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> { const t = await serverT(); return { title: t("ძებნის შედეგები"), robots: { index: false, follow: true },
  };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const t = await serverT();
  const { q = "" } = await searchParams;
  const query = q.trim();
  const source: ListingSource = { kind: "search", q: query };
  const first = query ? await queryListing(source) : null;
  const categories = query ? searchCategories(await categoryTree(), query, 8) : [];

  // §12, §17: a search result renders per request, so there is no reason for
  // its cards to quote the Excel snapshot
  return (
    <SeedStock skus={(first?.items ?? []).map((p) => p.sku)}>
    <section className="eh-container pb-16">
      <Breadcrumb trail={[{ label: t("ძებნა") }]} />
      <h1 className="eh-display pb-2 text-[27px] leading-9 lg:text-[36px]">
        {t("ძებნის შედეგები")}
      </h1>
      {query && (
        <p className="pb-2 text-[13px] font-light text-black/60">
          {t("მოთხოვნა")}: <span className="font-medium text-black">„{query}“</span>{" "}
          — {t("ნაპოვნია")}{" "}
          {formatNumber(first?.total ?? 0)}
          {first?.more ? "+" : ""} {t("პროდუქტი")}
        </p>
      )}
      {/* a Latin query answered in Georgian says so, rather than quietly
          showing results for a word the visitor did not type */}
      {first?.resolvedQuery && (
        <p className="pb-6 text-[12px] font-light text-black/55">
          {t("ნაჩვენებია შედეგები სიტყვისთვის")}{" "}
          <span className="font-medium text-black">„{first.resolvedQuery}“</span>
        </p>
      )}

      {categories.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2">
          {categories.map((c) => (
            <Link
              key={c.href}
              href={c.href}
              className="border border-line-strong px-4 py-[7px] text-[12px] font-light transition-colors hover:border-black"
            >
              {t(c.label)}
            </Link>
          ))}
        </div>
      )}

      {!query ? (
        <div className="border border-line py-24 text-center">
          <p className="text-[15px] font-light text-black/60">{t("შეიყვანეთ საძებნი სიტყვა.")}</p>
        </div>
      ) : !first || first.total === 0 ? (
        <div className="border border-line py-24 text-center">
          <p className="text-[16px] font-light text-black/70">
            „{query}{t("“ — შედეგი ვერ მოიძებნა.")}
          </p>
          <p className="mt-2 text-[13px] font-light text-black/55">
            {t("შეამოწმეთ მართლწერა ან სცადეთ უფრო ზოგადი საკვანძო სიტყვა.")}
          </p>
          <Link href="/products/soft" className="eh-btn eh-btn--outlined mt-6">
            {t("კატეგორიების დათვალიერება")}
          </Link>
        </div>
      ) : (
        <ListingView source={source} initial={first} />
      )}
    </section>
    </SeedStock>
  );
}
