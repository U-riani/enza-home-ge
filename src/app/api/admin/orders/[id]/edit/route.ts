import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import {
  clearOrderItemPrice, editOrderDelivery, editOrderItems, setOrderItemPrice,
} from "@/lib/orders-admin";
import {
  EDIT_MESSAGES, normaliseDeliveryFields, normaliseItemChanges,
} from "@/lib/order-edit";
import { PRICE_MESSAGES, parseAgreedPrice, reasonAcceptable } from "@/lib/agreed-price";

/** both sets of refusals, so one lookup answers whichever function raised. */
const MESSAGES = { ...EDIT_MESSAGES, ...PRICE_MESSAGES };

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** §25 — the sales team edits the lines or the delivery details, always with a reason. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("orders.write");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
  }

  let body: {
    action?: string;
    reason?: string;
    changes?: { order_item_id?: string; sku?: string; quantity?: unknown }[];
    fields?: Record<string, unknown>;
    order_item_id?: unknown;
    price?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const by = gate.by;
  const reason = String(body.reason ?? "");

  try {
    if (body.action === "delivery") {
      const fields = normaliseDeliveryFields(body.fields);
      if (Object.keys(fields).length === 0) {
        return NextResponse.json({ error: MESSAGES.NO_CHANGES }, { status: 400 });
      }
      await editOrderDelivery(id, fields, reason, by);
      return NextResponse.json({ ok: true });
    }

    /**
     * The agreed price, and putting it back (0037).
     *
     * 🔴 THE PRICE IS PARSED HERE AND REFUSED HERE, not only in the form. The
     * form is a courtesy — this route is reachable with any body, and `0`,
     * `-5`, `""` and `"abc"` all arrive as the same thing: not a price. The
     * database refuses them a third time, which is where the guarantee
     * actually lives.
     */
    if (body.action === "price" || body.action === "price-reset") {
      const itemId = String(body.order_item_id ?? "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(itemId)) {
        return NextResponse.json({ error: "არასწორი პოზიცია." }, { status: 400 });
      }
      if (!reasonAcceptable(reason)) {
        return NextResponse.json({ error: MESSAGES.REASON_REQUIRED }, { status: 400 });
      }

      if (body.action === "price-reset") {
        const reset = await clearOrderItemPrice(id, itemId, reason, by);
        return NextResponse.json({ ok: true, ...reset });
      }

      const price = parseAgreedPrice(body.price);
      if (price === null) {
        return NextResponse.json({ error: MESSAGES.PRICE_INVALID }, { status: 400 });
      }
      const result = await setOrderItemPrice(id, itemId, price, reason, by);
      return NextResponse.json({ ok: true, ...result });
    }

    if (body.action !== "items") {
      return NextResponse.json({ error: "უცნობი მოქმედება." }, { status: 400 });
    }

    const changes = normaliseItemChanges(body.changes);
    if (changes.length === 0) {
      return NextResponse.json({ error: MESSAGES.NO_CHANGES }, { status: 400 });
    }

    const result = await editOrderItems(id, changes, reason, by);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const raw = err instanceof AdminDbError ? err.message : "";
    const key = Object.keys(MESSAGES).find((k) => raw.includes(k));
    if (key) return NextResponse.json({ error: MESSAGES[key] }, { status: 400 });

    // a configuration problem must say so, rather than reading as bad data
    if (raw.includes("SUPABASE_SERVICE_ROLE_KEY") || raw.includes("ბაზასთან კავშირი")) {
      return NextResponse.json({ error: raw }, { status: 503 });
    }
    return NextResponse.json({ error: "ცვლილება ვერ შეინახა." }, { status: 503 });
  }
}
