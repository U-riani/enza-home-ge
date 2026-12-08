import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { localeMeta } from "@/lib/page-meta";
import { productImage } from "@/data/product-shape";
import { notFound } from "next/navigation";
import { categoryBySlug, categoryTree, labelIn, routesIn, subcategoryIn, trailIn } from "@/lib/taxonomy";
import { getProductsIn } from "@/lib/catalogue";
import { queryListing, type ListingSource } from "@/lib/listing";
import { deliveryRule } from "@/lib/site-config";
import { ListingView } from "@/components/product/ListingView";
import { SeedStock } from "@/components/product/SeedStock";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { formatNumber } from "@/lib/format";
import { TrustBar } from "@/components/home/TrustBar";

type Params = { params: Promise<{ slug?: string[] }> };

/**
 * 🔴 A CATEGORY CREATED IN THE PANEL MUST NOT 404 UNTIL THE NEXT DEPLOY.
 *
 * These params are the categories that existed when the site was BUILT. With
 * `dynamicParams` left at its default they would also be the only ones that
 * ever render — Next answers 404 for any path not in the list — so the owner
 * would create a category, see it in the menu, click it and get „ვერ
 * მოიძებნა". Saying `true` makes an unlisted category render on first request
 * and then be cached like the rest.
 */
export const dynamicParams = true;

export async function generateStaticParams() {
  return routesIn(await categoryTree()).map(
    (slug) => ({ slug: slug.length ? slug : undefined }),
  );
}

/**
 * A path is a category only if the TREE says so. Checked against the database
 * on every request rather than against a compiled list, which is what makes a
 * removed or hidden category stop answering and a new one start.
 */
async function resolve(slug?: string[]) {
  const [category, sub] = slug ?? [];
  const tree = await categoryTree();
  if (category && !categoryBySlug(tree, category)) return null;
  if (category && sub && !subcategoryIn(tree, category, sub)) return null;
  return { category, sub, tree };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const t = await serverT();
  const { slug } = await params;
  const hit = await resolve(slug);
  if (!hit) return { title: t("კატეგორია ვერ მოიძებნა") };
  const label = t(labelIn(hit.tree, hit.category, hit.sub));
  const products = await getProductsIn(hit.category, hit.sub);
  const path = ["/products", hit.category, hit.sub].filter(Boolean).join("/");
  /**
   * 🔴 COMPOSED FROM TRANSLATED PIECES, NOT TRANSLATED AFTER COMPOSING.
   * `localeMeta` looks a whole sentence up in the dictionary, and a sentence
   * with a category name and a count interpolated into it can never be a key.
   * MEASURED on production: `/en/products/soft` served the title „Soft
   * furniture — მოდელები და ფასები" and the description „Soft furniture: 423
   * მოდელი ენზა ჰოუმისგან…" — half translated, on every one of the shop's
   * category pages, in the browser tab and in every search result.
   */
  return localeMeta({
    title: hit.category ? `${label} — ${t("მოდელები და ფასები")}` : "პროდუქცია — სრული კატალოგი",
    description: `${label}: ${formatNumber(products.length)} ${t("მოდელი ენზა ჰოუმისგან. ზომები, მასალები, მარაგის სტატუსი და შეკვეთის ვადა — ყველა პროდუქტზე.")}`,
    path,
    // a shared category link shows what is in it — the products are already
    // loaded here for the count, so this costs nothing
    images: products.slice(0, 4).map((p) => productImage(p.images[0], "full")),
  });
}

export default async function ProductsPage({ params }: Params) {
  const t = await serverT();
  const { slug } = await params;
  const hit = await resolve(slug);
  if (!hit) notFound();

  // the server renders the first page; the rest arrives through /api/listing
  const source: ListingSource = { kind: "category", category: hit.category, sub: hit.sub };
  const [first, delivery] = await Promise.all([queryListing(source), deliveryRule()]);
  /**
   * The category's own name, translated. A category with no `label_en` in the
   * panel still reads in English here, because the catalogue vocabulary takes
   * over — and a category that HAS one is already English before `t()` sees
   * it. MEASURED on production: the heading above the listing's description
   * („რბილი ავეჯი") was the last Georgian word left on `/en/products`.
   */
  const label = t(labelIn(hit.tree, hit.category, hit.sub));
  const trail = trailIn(hit.tree, hit.category, hit.sub).slice(1);

  // §12, §17: the first page of cards is prerendered, so its quantities come
  // from the ERP and not from the Excel snapshot. Later pages are fetched by
  // `ListingView` and ask for their own figures.

  return (
    <SeedStock skus={first.items.map((p) => p.sku)}>
      <section className="eh-container">
        <Breadcrumb trail={trail.length ? trail : [{ label: t("პროდუქცია") }]} />

        {/**
          * The category's name, once (owner's request, 2026-12-02).
          *
          * 🔴 WHAT WAS HERE WAS A THIRD BAR SAYING WHAT TWO OTHERS ALREADY
          * SAID. A centred block 120px tall carried the category name — which
          * the breadcrumb directly above it had just given — and the figure
          * „662 მოდელი", which the toolbar directly below it gives again as
          * „662 პროდუქტი". Between the pinned 156px header, the breadcrumb and
          * this, the first product card began 400px down a 900px screen.
          *
          * 🔴 THE `h1` STAYS, and that is why this is a reduction rather than
          * a deletion: it is the page's one heading, it carries the category
          * name for a screen reader arriving at the listing, and every search
          * result for this page is built on it. What goes is the size, the
          * centring, the 56px of padding and the repeated count.
          */}
        <h1 className="eh-display pb-4 pt-1 text-[20px] leading-7 lg:text-[22px] lg:leading-8">
          {hit.category ? label : t("ყველა პროდუქტი")}
        </h1>

        <ListingView source={source} initial={first} category={hit.category} sub={hit.sub} />
      </section>

      <section className="bg-surface py-12">
        <div className="eh-container max-w-[860px]">
          <h2 className="eh-display mb-4 text-[21px] leading-7">{label}</h2>
          <p className="text-[14px] font-light leading-7 text-black/70">
            {t("თითოეულ პროდუქტზე ნახავთ რეალურ ზომებს, მასალას, ქსოვილსა და მექანიზმს, ასევე")}
            {t("მარაგის მიმდინარე სტატუსს. მარაგში არსებული ნივთი იგზავნება მოკლე ვადაში;")}
            {t("შეკვეთით ჩამოსატანი მოდელის სავარაუდო ვადა მითითებულია პროდუქტის გვერდზე.")}
          </p>
          <p className="mt-4 text-[14px] font-light leading-7 text-black/70">
            {delivery.freeOver.toLocaleString("ka-GE")} {t("₾-ზე მეტ შენაძენზე მიწოდება და აწყობა")}
            {t("უფასოა მთელი საქართველოს მასშტაბით.")}
          </p>
        </div>
      </section>

      <TrustBar />
    </SeedStock>
  );
}
