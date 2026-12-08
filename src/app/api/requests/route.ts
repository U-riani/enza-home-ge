import { NextResponse, after } from "next/server";
import { submitRequest, type RequestItem, type SalesRequestInput } from "@/lib/requests";
import { notifyNewRequest } from "@/lib/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Receives a callback request from the storefront.
 *
 * The form used to "submit" into the visitor's own browser storage. It now
 * posts here, and the reference the customer is shown is the reference stored
 * in the database — so quoting it on the phone actually finds something.
 *
 * Everything is re-validated server-side; the body is a visitor's input, not a
 * trusted payload.
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  const items: RequestItem[] = rawItems.slice(0, 50).map((raw) => {
    const i = (raw ?? {}) as Record<string, unknown>;
    return {
      sku: String(i.sku ?? ""),
      name: String(i.name ?? ""),
      quantity: Number(i.quantity ?? 1),
      color: i.color ? String(i.color) : null,
      unitPrice: typeof i.unitPrice === "number" ? i.unitPrice : null,
      url: i.url ? String(i.url) : null,
    };
  });

  const input: SalesRequestInput = {
    kind: body.kind === "CART" ? "CART" : "PRODUCT",
    productId: typeof body.productId === "string" ? body.productId : null,
    items,
    fullName: String(body.fullName ?? ""),
    phone: String(body.phone ?? ""),
    email: body.email ? String(body.email) : undefined,
    comment: body.comment ? String(body.comment) : undefined,
    availabilityState: body.availabilityState ? String(body.availabilityState) : null,
    leadTime: body.leadTime ? String(body.leadTime) : null,
    priceKnown: Boolean(body.priceKnown),
    totalPrice: typeof body.totalPrice === "number" ? body.totalPrice : null,
    sourceUrl: body.sourceUrl ? String(body.sourceUrl) : null,
  };

  // the address is counted against the quota and never stored; see migration 0007
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim()
    || req.headers.get("x-real-ip")
    || null;

  const result = await submitRequest(input, ip);

  if (result.ok) {
    /**
     * The customer's confirmation does not wait on an inbox — but the send has
     * to outlive the response, and a bare call cannot promise that.
     *
     * 🔴 It WAS a bare call, and production proved what that means: the
     * container froze as the response went out and the TLS handshake to
     * api.resend.com was cut (`ECONNRESET`). The request was stored, the
     * customer saw their reference, and nobody was told. `after()` keeps the
     * function alive until the notification finishes.
     */
    after(() => notifyNewRequest(result.reference, input));
    return NextResponse.json(result, { status: 201 });
  }

  // 429 lets the form say "too many, try shortly" instead of "something broke"
  return NextResponse.json(result, { status: result.rateLimited ? 429 : 400 });
}
