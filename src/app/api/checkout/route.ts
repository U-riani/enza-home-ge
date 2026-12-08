import { NextResponse, after } from "next/server";
import { placeOrder, type CheckoutItem } from "@/lib/orders-server";
import { notifyNewOrder } from "@/lib/notify";
import { alertFailure } from "@/lib/alert";
import { availabilityFrom } from "@/lib/payments/availability";
import { cardPaymentEnabled } from "@/lib/site-config";
import { startBogPayment } from "@/lib/payments/start";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Turns a basket into an order (§50). Prices are never taken from the body. */
export async function POST(req: Request) {
  let body: {
    items?: CheckoutItem[];
    contact?: Record<string, string>;
    /** what the customer chose; verified below, never trusted as given */
    payment?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  if (items.length === 0) {
    return NextResponse.json({ ok: false, error: "კალათა ცარიელია." }, { status: 400 });
  }

  const c = body.contact ?? {};
  const name = String(c.name ?? "").trim();
  const phone = String(c.phone ?? "").trim();
  if (name.length < 2) {
    return NextResponse.json({ ok: false, error: "მიუთითეთ სახელი." }, { status: 400 });
  }
  if (phone.length < 5) {
    return NextResponse.json({ ok: false, error: "მიუთითეთ ტელეფონის ნომერი." }, { status: 400 });
  }
  if (!String(c.address ?? "").trim()) {
    return NextResponse.json({ ok: false, error: "მიუთითეთ მიწოდების მისამართი." }, { status: 400 });
  }

  /**
   * 🔴 THE BROWSER DOES NOT GET TO DECIDE THAT A CARD IS POSSIBLE. It asks,
   * and the server checks against the same decision the footer and the
   * checkout were rendered from. A request that asks for a card while no
   * gateway is configured gets a cash order rather than an error — the basket
   * is real either way, and refusing it over a stale page would lose the sale.
   */
  const wantsCard = String(body.payment ?? "").toUpperCase() === "BOG";
  const card = wantsCard && availabilityFrom(await cardPaymentEnabled()).online === "bog";

  const result = await placeOrder(items, {
    name,
    phone,
    email: String(c.email ?? "").trim() || undefined,
    address: String(c.address ?? "").trim(),
    city: String(c.city ?? "").trim() || undefined,
    note: String(c.note ?? "").trim() || undefined,
    paymentMethod: card ? "BOG" : "CASH",
  });

  // §22: the sales team has to know a sale happened — but the customer should
  // not wait for an email to be delivered. `after` runs this once the response
  // has been sent and keeps the function alive for it, which is the one thing
  // a bare fire-and-forget could not promise: measured, it was taking ~1.4s off
  // the confirmation the customer was staring at.
  if (result.ok) {
    const orderId = result.order.order_id;
    after(() => notifyNewOrder(orderId));
  } else if (result.unexpected) {
    // §45: a checkout that broke for a reason nothing recognised is a sale
    // lost in silence. Recorded always, emailed at most hourly — and after
    // the response, so the customer never waits for it.
    const skus = items.map((i) => String(i.sku)).slice(0, 10);
    after(() =>
      alertFailure("CHECKOUT_FAILURE", result.unexpected!, { skus, lines: items.length }),
    );
  }

  /**
   * The order exists; now open the payment.
   *
   * This runs BEFORE the response and not in `after()`, because the customer
   * cannot be redirected to a bank page whose address has not arrived yet.
   *
   * 🔴 A FAILURE HERE IS NOT A FAILED ORDER. The basket was placed, the stock
   * is reserved and the sales team has been told. So the answer stays a 201
   * and carries the reason the card step did not open — the checkout then
   * says the order is saved and will be settled on delivery, instead of
   * telling a customer their order failed when it did not.
   */
  let payment: { redirectUrl?: string; error?: string } | undefined;
  if (card && result.ok) {
    const started = await startBogPayment({
      id: result.order.order_id,
      number: result.order.order_number,
      total: Number(result.order.total),
      lines: items.length,
      buyer: { name, phone },
    });
    if (started.ok) {
      payment = { redirectUrl: started.redirectUrl };
    } else {
      payment = { error: started.error };
      console.error("[bog] could not open a payment", started.error, started.detail ?? "");
      const orderNumber = result.order.order_number;
      after(() =>
        alertFailure("BOG_START_FAILED", started.error, {
          order: orderNumber, detail: started.detail ?? null,
        }),
      );
    }
  }

  // `unexpected` carries the DATABASE's own words — a missing function, a
  // permission, a column name. It is for the owner's journal and the alert,
  // never for a customer's browser, so it is removed on the way out.
  const { unexpected: _owner, ...forCustomer } = result as typeof result & {
    unexpected?: string;
  };
  void _owner;
  return NextResponse.json(
    payment ? { ...forCustomer, payment } : forCustomer,
    { status: result.ok ? 201 : 400 },
  );
}
