import { SITE_URL } from "@/lib/site-url";
import { graph, organizationLd, websiteLd } from "@/lib/structured-data";
import { SITE_NAME } from "@/lib/share";

import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { CartDrawer } from "@/components/layout/CartDrawer";
import { ScrollToTop } from "@/components/ui/ScrollToTop";
import { loadActivePricing } from "@/lib/pricing";
import { PricingProvider, type PriceMap } from "@/lib/PricingProvider";
import { LiveStockProvider } from "@/lib/LiveStockProvider";
import { BusinessDataProvider } from "@/lib/BusinessDataProvider";
import { SiteConfigProvider } from "@/lib/SiteConfigProvider";
import { availabilityFrom } from "@/lib/payments/availability";
import {
  activePromotions, cardPaymentEnabled, deliveryRule, stockMessageSettings,
} from "@/lib/site-config";
import { setActiveStockMessages } from "@/lib/availability";
import { setActiveMedia } from "@/lib/media";
import { readMediaOverrides } from "@/lib/store/media-store";
import { MediaProvider } from "@/lib/MediaProvider";
import { StoreProvider } from "@/lib/store";
import { OrderProvider } from "@/lib/orders";
import { OrderRequestModal } from "@/components/product/OrderRequestModal";
import { getCategoryCounts } from "@/lib/catalogue";
import { CatalogueProvider, type CatalogueCounts } from "@/lib/CatalogueProvider";
import { categoryTree } from "@/lib/taxonomy";
import { serverT } from "@/lib/locale-server";

/**
 * The public storefront's shell: the header, the footer, the basket drawer and
 * every provider the shop's pages read from.
 *
 * 🔴 WHY THIS IS A COMPONENT AND NOT THE ROOT LAYOUT (owner's request,
 * 2026-11-19). All of this used to live in `src/app/layout.tsx`, which wraps
 * EVERY route — so the admin panel was served with the shop's top menus, the
 * category bar and the footer links above and below the owner's own tools,
 * taking up the working area and reading as if the panel were a page of the
 * shop. It also meant every admin screen paid for the five catalogue and
 * pricing reads below before it could draw anything it actually needed.
 *
 * The chrome now belongs to the `(site)` route group alone. `/admin/*` sits
 * outside that group and so never renders any of it.
 *
 * It stayed a component rather than simply becoming `(site)/layout.tsx`
 * because the 404 page cannot use that layout: an address that matches no
 * route at all belongs to no route group, so Next renders
 * `src/app/not-found.tsx` against the ROOT layout. Without a shared shell the
 * commonest 404 of all — a mistyped URL — would have lost the header and the
 * footer, which is how the chrome came to wrap the admin panel in the first
 * place. One definition, used by both.
 */
export async function SiteShell({ children }: { children: React.ReactNode }) {
  // the menus need per-category totals. They are aggregated in SQL, not by
  // loading the catalogue here: this renders on every page of the site,
  // and counting 3,204 products to print five numbers made every page depend on
  // a full catalogue read.
  const t = await serverT();
  // the availability engine's language is installed in `[lang]/layout.tsx`,
  // which is the parent of BOTH this shell and the page — see the note there
  const counts: CatalogueCounts = await getCategoryCounts();

  // the categories themselves (0031). Read here, once, and handed to every
  // menu through the same provider the counts travel in — so the header, the
  // drawer and the sidebar cannot be showing three different trees.
  const tree = await categoryTree();

  // §6: the campaign and the delivery rule come from the database, never from
  // the page source
  const [promotions, delivery] = await Promise.all([activePromotions(), deliveryRule()]);

  const active = await loadActivePricing();
  const prices: PriceMap = {};
  for (const [sku, r] of active) prices[sku] = { price: r.price, oldPrice: r.oldPrice };

  /**
   * Stock and MTS/MTO are NOT read from the blob store any more.
   *
   * Every page render used to fetch `data/inventory/current.json` and
   * `data/master/current.json`, and both could only ever come back null: the
   * upload that wrote them was retired when APEX became the source (the
   * publish route answers 501 for these two), and quantities now arrive live
   * from the ERP mirror through `LiveStockProvider`. Production's own HTML
   * said so — `"inventory":null,"master":null` on every page — while two blob
   * calls were made to find it out, on all 3,310 of them.
   *
   * What answers now is what answered before: the snapshots compiled into
   * `src/data`, which `availability.ts` holds by default. `setActiveBusinessData`
   * stays as the seam that installs other data (the tests use it, and a
   * restored publish path would).
   */
  // §40: the owner's switch, read per request — see `availability.ts` for why
  // an environment variable could not do this job
  const cardEnabled = await cardPaymentEnabled();

  // §29: the owner's wording for an empty shelf, installed on the server and
  // handed to the client below so one page cannot render two sentences
  const stockMessages = await stockMessageSettings();
  setActiveStockMessages(stockMessages);

  // the owner's replaced editorial photographs; empty until the first upload,
  // and every slot keeps its original URL as the default
  const media = await readMediaOverrides().catch(() => ({}));
  setActiveMedia(media);

  return (
    <>
      {/* Who this shop is and that it can be searched — on every page of the
          storefront, because a crawler may arrive at any of them first.
          Everything in here is a fact the site already publishes; see
          structured-data.ts for what is deliberately left out. The admin
          panel is not the shop and no longer carries it. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            graph(
              organizationLd(SITE_URL, SITE_NAME),
              websiteLd(SITE_URL, SITE_NAME),
            ),
          ),
        }}
      />
      <CatalogueProvider counts={counts} tree={tree}>
      <SiteConfigProvider config={{ promotions, delivery, payment: availabilityFrom(cardEnabled) }}>
      <PricingProvider prices={prices}>
      <LiveStockProvider>
      <MediaProvider overrides={media}>
      <BusinessDataProvider messages={stockMessages}>
      <StoreProvider>
        <OrderProvider>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:bg-black focus:px-4 focus:py-2 focus:text-white"
        >
          {t("მთავარ შიგთავსზე გადასვლა")}
        </a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <CartDrawer />
        <OrderRequestModal />
        <ScrollToTop />
        </OrderProvider>
      </StoreProvider>
      </BusinessDataProvider>
      </MediaProvider>
      </LiveStockProvider>
      </PricingProvider>
      </SiteConfigProvider>
      </CatalogueProvider>
    </>
  );
}
