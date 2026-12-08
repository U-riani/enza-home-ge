import "server-only";
import type { SalesRequestInput } from "@/lib/request-types";
import { ADMIN_DB_READY, selectAdmin } from "@/lib/admin-db";
import { SITE_URL } from "@/lib/site-url";
import {
  orderNotificationHtml, orderNotificationSubject,
  type NotifyOrder, type NotifyOrderItem,
} from "@/lib/notify-order-body";

/**
 * Tells the sales team a request has arrived.
 *
 * Without this the owner has to remember to open the admin screen, which is
 * how callbacks get missed. Email, because the recipient is a shared sales
 * inbox and a phone number is not needed to read it.
 *
 * Two rules it must never break:
 *
 *   1. A failure here NEVER fails the request. The row is already written; a
 *      silent inbox is a nuisance, a lost customer is not. Every path returns
 *      instead of throwing, and the caller does not wait on the result.
 *
 *   2. It stays quiet when unconfigured. With no provider key there is simply
 *      no email, and the admin screen remains the way requests are read.
 *
 * Swapping Resend for an SMS provider is this one file: `sendEmail` is the
 * only place that knows who delivers the message.
 */

const API_KEY = process.env.RESEND_API_KEY;
const TO = process.env.NOTIFY_EMAIL_TO;
/** Must be a sender the provider has verified for the domain. */
const FROM = process.env.NOTIFY_EMAIL_FROM ?? "Enza Home <onboarding@resend.dev>";
/**
 * The one sender Resend accepts without a verified domain.
 *
 * Used only as a retry, and it exists because of a real silent failure: the
 * configured sender was on a domain nobody had verified, so Resend answered
 * 403 to every notification this site has ever sent — requests included —
 * and the only trace was a line in the server log. A notification that
 * arrives from a generic address beats one that never arrives, and the retry
 * stops happening by itself the day a domain is verified.
 */
const FALLBACK_FROM = "Enza Home <onboarding@resend.dev>";

export const NOTIFICATIONS_CONFIGURED = Boolean(API_KEY && TO);

const CURRENCY = "₾";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function body(reference: string, input: SalesRequestInput): string {
  const lines = input.items
    .map((i) => {
      const price = i.unitPrice === null
        ? "ფასი დასაზუსტებელია"
        : `${i.unitPrice.toLocaleString("ka-GE")} ${CURRENCY}`;
      const colour = i.color ? ` · ${escapeHtml(i.color)}` : "";
      const name = i.url
        ? `<a href="${escapeHtml(i.url)}">${escapeHtml(i.name)}</a>`
        : escapeHtml(i.name);
      return `<li>${name}${colour} — ${i.quantity} ცალი · ${price}<br>
        <span style="color:#666;font-size:12px">SKU ${escapeHtml(i.sku)}</span></li>`;
    })
    .join("");

  const total = typeof input.totalPrice === "number"
    ? `${input.totalPrice.toLocaleString("ka-GE")} ${CURRENCY}`
    : "დასაზუსტებელია";

  return `
    <div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.6;color:#111">
      <p style="font-size:16px"><strong>ახალი მოთხოვნა — ${escapeHtml(reference)}</strong></p>
      <p>
        ${escapeHtml(input.fullName)}<br>
        <a href="tel:${escapeHtml(input.phone)}">${escapeHtml(input.phone)}</a>
        ${input.email ? `<br><a href="mailto:${escapeHtml(input.email)}">${escapeHtml(input.email)}</a>` : ""}
      </p>
      ${input.comment ? `<p style="background:#f5f5f5;padding:10px">${escapeHtml(input.comment)}</p>` : ""}
      <ul>${lines}</ul>
      <p>ჯამი: <strong>${total}</strong>${input.priceKnown ? "" : " (შეიცავს ფასდაუდგენელ პოზიციას)"}</p>
      <p style="color:#666;font-size:12px">
        ${input.kind === "CART" ? "კალათიდან" : "პროდუქტის გვერდიდან"}
        ${input.sourceUrl ? ` · <a href="${escapeHtml(input.sourceUrl)}">${escapeHtml(input.sourceUrl)}</a>` : ""}
        <br>ნომერი დაუდასტურებელია — SMS ვერიფიკაცია ჯერ არ არის აქტიური.
      </p>
    </div>`;
}

async function post(from: string, subject: string, html: string, timeoutMs: number) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined,
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: TO!.split(",").map((t) => t.trim()).filter(Boolean),
      subject,
      html,
    }),
    cache: "no-store",
  });
  return { ok: res.ok, status: res.status, body: res.ok ? "" : (await res.text()).slice(0, 300) };
}

async function sendEmail(subject: string, html: string, timeoutMs = 0): Promise<void> {
  const first = await post(FROM, subject, html, timeoutMs);
  if (first.ok) return;

  // an unverified sender domain is a configuration problem the shop cannot see
  // from the outside; send it from the address the provider always accepts and
  // say so in the log, rather than dropping the message
  if (first.status === 403 && /not verified/i.test(first.body) && FROM !== FALLBACK_FROM) {
    const retry = await post(FALLBACK_FROM, subject, html, timeoutMs);
    if (retry.ok) {
      console.warn(
        "[notify] sender domain is not verified in Resend — sent from",
        FALLBACK_FROM, "instead. Verify the domain, or set NOTIFY_EMAIL_FROM to it.",
      );
      return;
    }
    console.error("[notify] fallback sender refused too:", retry.status, retry.body);
    return;
  }
  console.error("[notify] provider refused:", first.status, first.body);
}

/**
 * Tells the sales team a request arrived. Never throws.
 *
 * 🔴 IT RETURNS A PROMISE, AND THAT IS THE POINT. It used to be
 * fire-and-forget — `void sendEmail(...)` with nothing to await — and on a
 * serverless platform that is not „send it in the background", it is „send it
 * if the function happens to still be alive". Measured on production: the
 * request was stored, the customer got their reference, and the log said
 *
 *   [notify] failed: TypeError: fetch failed
 *     Client network socket disconnected before secure TLS connection was
 *     established — ECONNRESET, host: api.resend.com
 *
 * The container was frozen the moment the response went out, mid-handshake.
 * The checkout route already knew this and wrapped its notification in
 * `after()`; this one did not, so the e-mail only ever arrived by luck.
 *
 * Both halves are needed: `after()` at the call site keeps the function alive,
 * and this awaits the send so there is something for it to wait ON.
 */
export async function notifyNewRequest(
  reference: string, input: SalesRequestInput,
): Promise<void> {
  if (!NOTIFICATIONS_CONFIGURED) return;
  const subject = `ახალი მოთხოვნა ${reference} — ${input.fullName}`;
  try {
    // the same 4s ceiling the order notification uses: a provider that hangs
    // must not hold the function open until the platform kills it
    await Promise.race([
      sendEmail(subject, body(reference, input)),
      new Promise<void>((resolve) => setTimeout(resolve, 4000)),
    ]);
  } catch (err) {
    console.error("[notify] failed:", err);
  }
}

// ---------------------------------------------------------------------
// §22, §23, §24 — an order has arrived
// ---------------------------------------------------------------------

/** The site's own address, for the link in the email. */
const SITE = SITE_URL;

type OrderRow = {
  order_number: string;
  created_at: string;
  contact_name: string;
  phone: string;
  phone_verified_at: string | null;
  email: string | null;
  delivery_city: string | null;
  delivery_address: string | null;
  note: string | null;
  payment_method: string;
  subtotal: string;
  delivery_cost: string;
  total: string;
  order_items: {
    id: string;
    product_name_at_purchase: string;
    sku_at_purchase: string;
    apex_product_code: string | null;
    colour: string | null;
    quantity: number;
    unit_price_at_purchase: string;
    line_total: string;
    status: string;
  }[];
  inventory_reservations: { order_item_id: string | null; quantity: number; status: string }[];
};

/**
 * Tells the sales team an order has arrived.
 *
 * UNLIKE `notifyNewRequest`, this one is neither awaited by the response nor
 * simply fired and forgotten: the checkout route schedules it with Next's
 * `after()`, which runs it once the response has been sent AND keeps the
 * function alive until it finishes. Awaiting it cost the customer ~1.4s on the
 * confirmation; a bare fire-and-forget risks the send being cut off with the
 * function. The 4s ceiling below stays anyway — a notification must never be
 * the reason a request hangs around.
 *
 * The content is read back from the database, never taken from the checkout
 * request: the prices and the stock holds are decided there (§20), and an
 * email composed from the browser's version of events would be a second
 * account of the sale.
 */
export async function notifyNewOrder(orderId: string): Promise<void> {
  if (!NOTIFICATIONS_CONFIGURED || !ADMIN_DB_READY) return;
  // the whole thing, not just the send: the database read has no timeout of
  // its own, and a notification must never be able to hold up a checkout
  await Promise.race([
    composeAndSend(orderId),
    new Promise<void>((resolve) => setTimeout(resolve, 4000)),
  ]);
}

async function composeAndSend(orderId: string): Promise<void> {
  try {
    const rows = await selectAdmin<OrderRow[]>(
      `orders?id=eq.${orderId}&select=order_number,created_at,contact_name,phone,` +
        `phone_verified_at,email,delivery_city,delivery_address,note,payment_method,` +
        `subtotal,delivery_cost,total,order_items(*),inventory_reservations(order_item_id,quantity,status)`,
    );
    const row = rows[0];
    if (!row) return;

    const held = new Map<string, number>();
    for (const r of row.inventory_reservations ?? []) {
      if (!r.order_item_id) continue;
      if (r.status !== "ACTIVE" && r.status !== "PENDING_APEX_DEDUCTION") continue;
      held.set(r.order_item_id, (held.get(r.order_item_id) ?? 0) + r.quantity);
    }

    const items: NotifyOrderItem[] = (row.order_items ?? [])
      .filter((i) => i.status === "ACTIVE")
      .map((i) => ({
        product_name_at_purchase: i.product_name_at_purchase,
        sku_at_purchase: i.sku_at_purchase,
        apex_product_code: i.apex_product_code,
        colour: i.colour,
        quantity: i.quantity,
        unit_price_at_purchase: i.unit_price_at_purchase,
        line_total: i.line_total,
        reserved: held.get(i.id) ?? 0,
      }));

    const order: NotifyOrder = { ...row, items };
    await sendEmail(
      orderNotificationSubject(order),
      orderNotificationHtml(order, `${SITE}/admin/orders`),
      3000,
    );
  } catch (err) {
    // a silent inbox is a nuisance; a failed checkout is a lost sale
    console.error("[notify] order notification failed:", err);
  }
}

// ---------------------------------------------------------------------
// §17, §45 — the nightly sync went wrong
// ---------------------------------------------------------------------

/**
 * Tells the sales team the stock synchronisation failed.
 *
 * The journal already records it (§45), and the admin screens now say it in a
 * strip — but both need somebody to open them. A sync that stops is the
 * quietest serious failure this site has: every page keeps showing yesterday's
 * figures with full confidence, and the checkout keeps refusing or allowing
 * orders against them.
 *
 * Awaited with its own ceiling, like the order notification: this runs in a
 * cron whose response nobody reads, so a fire-and-forget send could be cut
 * off with the function and nobody would ever know twice over.
 */
export async function notifySyncFailure(
  reason: string,
  detail?: Record<string, unknown>,
): Promise<void> {
  if (!NOTIFICATIONS_CONFIGURED) return;
  const when = new Date().toISOString();
  const rows = detail
    ? Object.entries(detail)
        .map(([k, v]) => `<li>${escapeHtml(k)}: ${escapeHtml(String(v))}</li>`)
        .join("")
    : "";
  const html = `
    <div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.6;color:#111">
      <p style="font-size:16px"><strong>მარაგის სინქრონიზაცია ჩავარდა</strong></p>
      <p style="background:#fdf1f1;border:1px solid #e0b4b4;padding:10px">
        ${escapeHtml(reason)}
      </p>
      ${rows ? `<ul>${rows}</ul>` : ""}
      <p style="color:#666;font-size:12px">
        საიტი აჩვენებს ბოლო წარმატებული სინქრონიზაციის რიცხვებს — ანუ მარაგი
        ძველია, სანამ ეს არ გამოსწორდება. ჟურნალი: /admin/integrations
        <br>${escapeHtml(when)}
      </p>
    </div>`;
  try {
    await sendEmail("მარაგის სინქრონიზაცია ჩავარდა — ENZA", html, 5000);
  } catch (err) {
    console.error("[notify] could not report the sync failure:", err);
  }
}
