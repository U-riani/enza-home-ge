import "server-only";

/**
 * The two database calls the payment flow needs, and nothing else.
 *
 * WHY NOT `rpcAdmin` FROM `admin-db.ts`. That module can read and write any
 * table with the service role, and its exports are a general-purpose door. The
 * BoG callback URL is public by necessity, and the safest thing to put behind
 * a public URL is the smallest possible surface: this module can call exactly
 * two SECURITY DEFINER functions, both of which validate their own arguments
 * (`start_gateway_payment`, `settle_gateway_payment`), and nothing that
 * reaches here can select, update or delete anything else.
 *
 * (`alert.ts` does reach `admin-db` from public routes already, to write the
 * failure journal — a deliberate, equally narrow exception, not a reason to
 * widen this one.)
 */

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const PAYMENT_STORE_READY = Boolean(URL_ && SERVICE);

export type StoreResult<T> = { ok: true; value: T } | { ok: false; error: string };

async function rpc<T>(
  fn: "start_gateway_payment" | "settle_gateway_payment" | "pending_gateway_reference",
  args: Record<string, unknown>,
): Promise<StoreResult<T>> {
  if (!PAYMENT_STORE_READY) return { ok: false, error: "STORE_NOT_CONFIGURED" };

  let res: Response;
  try {
    res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: SERVICE!,
        Authorization: `Bearer ${SERVICE!}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, error: "DB_UNREACHABLE" };
  }

  const text = await res.text();
  if (!res.ok) {
    /**
     * The function's own exception name is the useful part: ORDER_ALREADY_PAID
     * and AMOUNT_MISMATCH are decisions, not outages, and the caller has to be
     * able to tell them apart from a database that fell over.
     */
    const named = /(ORDER_NOT_FOUND|ORDER_ALREADY_PAID|AMOUNT_MISMATCH|PAYMENT_NOT_FOUND|PROVIDER_UNKNOWN|REFERENCE_REQUIRED)/
      .exec(text)?.[1];
    return { ok: false, error: named ?? `DB_${res.status}: ${text.slice(0, 200)}` };
  }
  return { ok: true, value: (text ? JSON.parse(text) : null) as T };
}

/** Records that the customer is being sent to the bank. Returns the payment row's id. */
export function startGatewayPayment(
  orderId: string, provider: "BOG" | "TBC", reference: string, amount: number,
): Promise<StoreResult<string>> {
  return rpc<string>("start_gateway_payment", {
    p_order: orderId, p_provider: provider, p_reference: reference, p_amount: amount,
  });
}

export type Settled = {
  order_id: string;
  status: "PAID" | "FAILED" | "PENDING" | "VOID";
  changed: boolean;
  reason?: string;
};

/** Applies the bank's verdict. Safe to call again with the same reference. */
export function settleGatewayPayment(
  provider: "BOG" | "TBC", reference: string, paid: boolean,
  amount: number | null, transactionId: string | null,
): Promise<StoreResult<Settled>> {
  return rpc<Settled>("settle_gateway_payment", {
    p_provider: provider, p_reference: reference, p_paid: paid,
    p_amount: amount, p_transaction_id: transactionId,
  });
}

/**
 * The bank's reference for an order's unsettled payment, or null.
 *
 * Only ever used to recover a payment whose callback was lost — see the
 * function's own note in migration 0030.
 */
export function pendingGatewayReference(
  orderNumber: string, provider: "BOG" | "TBC",
): Promise<StoreResult<string | null>> {
  return rpc<string | null>("pending_gateway_reference", {
    p_order_number: orderNumber, p_provider: provider,
  });
}
