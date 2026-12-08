import "server-only";

/**
 * Was this order paid? — read for the customer's own return page.
 *
 * 🔴 WHY IT IS NOT A PostgREST SELECT. `orders` is behind row level security
 * and the return page has no session: the customer may well be a guest. The
 * obvious shortcut is the service-role key, and that would turn a page reached
 * by URL into a reader of every order in the shop. So this asks a function
 * that answers ONE question about ONE order number and returns nothing else —
 * no name, no telephone, no address, no items.
 *
 * The token on the link is what makes the order number safe to send (see
 * `return-link.ts`); this is what makes the ANSWER safe to give.
 */

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

export type Outcome =
  | { ok: true; paid: boolean; failed: boolean; total: number | null }
  | { ok: false };

export async function paymentOutcome(orderNumber: string): Promise<Outcome> {
  if (!URL_ || !SERVICE) return { ok: false };

  let res: Response;
  try {
    res = await fetch(`${URL_}/rest/v1/rpc/order_payment_outcome`, {
      method: "POST",
      headers: {
        apikey: SERVICE,
        Authorization: `Bearer ${SERVICE}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_order_number: orderNumber }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false };
  }
  if (!res.ok) return { ok: false };

  let row: { payment_status?: string; total?: number | string } | null;
  try {
    row = JSON.parse(await res.text()) as typeof row;
  } catch {
    return { ok: false };
  }
  if (!row || !row.payment_status) return { ok: false };

  const total = Number(row.total);
  return {
    ok: true,
    paid: row.payment_status === "PAID",
    failed: row.payment_status === "FAILED",
    total: Number.isFinite(total) ? total : null,
  };
}
