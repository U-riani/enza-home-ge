import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { serverT } from "@/lib/locale-server";
import type { Metadata } from "next";
import { metaFor } from "@/lib/page-meta";
import { formatPriceFlat } from "@/lib/format";
import { returnTokenValid } from "@/lib/payments/return-link";
import { paymentOutcome } from "@/lib/payments/outcome";
import { reconcileBogPayment } from "@/lib/payments/reconcile";

export const dynamic = "force-dynamic";

export const generateMetadata = metaFor({
  title: "გადახდის შედეგი",
  description: "ბარათით გადახდის შედეგი და შეკვეთის ნომერი.",
  path: "/checkout/done",
  // never indexed: it exists only as a landing spot for one customer's redirect
  noIndex: true,
});

/**
 * Where Bank of Georgia sends the customer back to.
 *
 * 🔴 `?r=success` IS NOT EVIDENCE AND IS NOT USED AS SUCH. It is a query
 * parameter on a URL the customer's own browser follows, so anyone can type
 * it. What this page shows comes from the database — the state the bank's
 * server-to-server callback wrote — and `r` is used for one thing only:
 * telling a customer who was *sent back on the failure link* that nothing was
 * charged, in the window before any callback has arrived.
 *
 * The order is only read when `?t=` verifies (`returnTokenValid`). Without
 * that the order numbers come from a counter and the page would be a way to
 * walk through other people's orders.
 */
export default async function CheckoutDone({
  searchParams,
}: {
  searchParams: Promise<{ order?: string; t?: string; r?: string }>;
}) {
  const translate = await serverT();
  const { order = "", t, r } = await searchParams;
  const number = order.trim();
  const allowed = Boolean(number) && returnTokenValid(number, t);

  if (!allowed) {
    return (
      <Shell title={translate("ბმული არ არის სწორი")}>
        <p>
          {translate("გადახდის შედეგის ნახვა ამ ბმულით ვერ ხერხდება. თუ შეკვეთა გააფორმეთ,")}
          {translate("ნომერი ელფოსტაზე მიიღეთ და კონსულტანტი დაგიკავშირდებათ.")}
        </p>
        <Back />
      </Shell>
    );
  }

  /**
   * 🔴 BEFORE READING, ASK THE BANK — but only when it can matter.
   *
   * A lost callback would leave a customer who paid recorded as unpaid, and
   * this page is the one moment we know they have just come back from the
   * payment. So an unsettled payment is reconciled against BoG over our own
   * authenticated connection first. Once settled there is no pending
   * reference left, so this costs nothing on a reload and cannot be used to
   * hammer the bank: the link is signed, and the work stops after the first
   * successful settlement.
   */
  await reconcileBogPayment(number).catch(() => "unchanged");

  const found = await paymentOutcome(number);

  if (!found.ok) {
    /**
     * The link is genuine but the order cannot be read right now. „We cannot
     * tell you" is the honest answer; „not paid" would be a guess, and this is
     * the one page where a guess costs the customer a second payment.
     */
    return (
      <Shell title={`${translate("შეკვეთა")} ${number}`}>
        <p>
          {translate("შეკვეთა შენახულია. გადახდის სტატუსი ამ წამს ვერ წავიკითხეთ — კონსულტანტი")}
          {translate("დაგიკავშირდებათ და დაგიდასტურებთ.")}
        </p>
        <Back />
      </Shell>
    );
  }

  const { paid, failed, total } = found;

  return (
    <Shell title={paid ? translate("გადახდა მიღებულია") : failed ? translate("გადახდა არ შედგა") : `${translate("შეკვეთა")} ${number}`}>
      <p>
        {translate("შეკვეთის ნომერი")} <strong className="font-medium text-black">{number}</strong>
        {total !== null && <> · {formatPriceFlat(total)}</>}
      </p>

      {paid && (
        <p>
          {translate("თანხა ჩამოიჭრა და შეკვეთა გადახდილია. კონსულტანტი დაგიკავშირდებათ")}
          {translate("მიწოდების ვადის დასაზუსტებლად.")}
        </p>
      )}

      {failed && (
        <p>
          {translate("თანხა არ ჩამოიჭრა. შეკვეთა მაინც შენახულია — შეგიძლიათ მიწოდებისას")}{" "}
          {translate("ნაღდით გადაიხადოთ; კონსულტანტი დაგიკავშირდებათ.")}
        </p>
      )}

      {!paid && !failed && (
        <p>
          {r === "fail"
            ? translate("გადახდა არ დასრულდა და თანხა არ ჩამოიჭრა. შეკვეთა შენახულია — ანაზღაურება მიწოდებისას შესაძლებელია.")
            : translate("გადახდა მუშავდება. ბანკის დადასტურებას ვიღებთ რამდენიმე წუთში — შეკვეთა შენახულია.")}
        </p>
      )}

      <Back />
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="eh-container py-16 lg:py-24">
      <div className="mx-auto max-w-[520px] border border-line p-7 text-center">
        <h1 className="eh-display text-[22px] leading-8">{title}</h1>
        <div className="mt-4 space-y-3 text-[13px] font-light leading-6 text-black/70">
          {children}
        </div>
      </div>
    </section>
  );
}

async function Back() {
  const translate = await serverT();
  return (
    <p className="pt-2">
      <Link href="/" className="eh-btn eh-btn--outlined !h-10 !px-5 !text-[12px]">
        {translate("მთავარ გვერდზე")}
      </Link>
    </p>
  );
}
