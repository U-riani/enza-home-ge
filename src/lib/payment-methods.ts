/**
 * What this shop can actually take as payment.
 *
 * 🔴 WHY THIS IS A FUNCTION. The footer listed **VISA · Mastercard · BOG ·
 * TBC · Amex** under the heading „გადახდის მეთოდები" while the only thing the
 * checkout accepts is cash on delivery — the card logos were decoration
 * copied from the reference site. A customer reads five card brands, fills a
 * basket, and finds out at the end that none of them is possible. The same
 * kind of promise the storefront refuses to make anywhere else: it never shows
 * a price it cannot charge or a stock figure it cannot back.
 *
 * So the list is derived from configuration rather than typed out, and the day
 * an online gateway is switched on the footer starts saying so by itself —
 * the checkout and the footer cannot drift apart again.
 *
 * 🔴 WHY THESE FUNCTIONS TAKE AN ARGUMENT RATHER THAN READING `process.env`.
 * They did read it, and that was a defect, proven from the built bundle: the
 * footer and the product tab are client components, Next gives the browser
 * only `NEXT_PUBLIC_*`, and the emitted chunk contains
 * `(e.PAYMENT_PROVIDER ?? "")` against an environment that will never hold it.
 * So `PAYMENT_PROVIDER=bog` would render the card on the server, render cash
 * in the browser, and settle on cash after hydration — the switch could not
 * work, and nothing would have said so. The decision is now made once on the
 * server (`payments/availability.ts`) and handed down through `SiteConfig`.
 */

export type PaymentMethod = { id: "cash" | "card"; label: string };

export const CASH: PaymentMethod = {
  id: "cash",
  label: "ნაღდი ანგარიშსწორება მიწოდებისას",
};

/**
 * What the shop can take, decided on the server.
 *
 * `online` is `"bog"` only when the gateway is BOTH chosen and configured —
 * a `PAYMENT_PROVIDER` with no credentials behind it would otherwise offer a
 * card button that cannot reach a bank.
 */
export type PaymentAvailability = { online: "bog" | null };

export const CASH_ONLY: PaymentAvailability = { online: null };

export function paymentMethods(av: PaymentAvailability = CASH_ONLY): PaymentMethod[] {
  if (!av.online) return [CASH];
  return [{ id: "card", label: "ბარათით — BOG" }, CASH];
}

/** Whether an online gateway is live, for the copy that promises one. */
export function onlinePaymentReady(av: PaymentAvailability = CASH_ONLY): boolean {
  return av.online !== null;
}

/**
 * What the product page's „გადახდის მეთოდები" tab may say.
 *
 * 🔴 It used to say „ვიღებთ Visa, Mastercard და American Express ბარათებს.
 * გადახდა მუშავდება დაცული SSL არხით" and „9 თვემდე უპროცენტო განვადება" on
 * EVERY product page, while the checkout takes cash on delivery and nothing
 * else. Instalments are a claim about a bank agreement that does not exist.
 */
export function paymentTabRows(av: PaymentAvailability = CASH_ONLY): [string, string][] {
  const rows: [string, string][] = [];
  if (onlinePaymentReady(av)) {
    rows.push([
      "ბარათით გადახდა",
      "გადახდა მუშავდება ბანკის დაცულ გვერდზე; ბარათის მონაცემები ჩვენამდე არ აღწევს.",
    ]);
  }
  rows.push([
    "გადახდა მიღებისას",
    "ნაღდი ანგარიშსწორება კურიერთან, პროდუქციის მიღებისას.",
  ]);
  if (!onlinePaymentReady(av)) {
    rows.push([
      "ონლაინ გადახდა",
      "ბარათით გადახდა მალე დაემატება — სანამ ეს მოხდება, შეკვეთა მიღებისას ანაზღაურდება.",
    ]);
  }
  return rows;
}
