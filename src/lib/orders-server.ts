import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/auth/server";
import { SMS_CONFIGURED } from "@/lib/sms";
import { phoneGate } from "@/lib/phone-gate";
import { parseShortage, shortageText, type AvailabilityRow } from "@/lib/cart-availability";
import { refusalFor } from "@/lib/order-errors";

/**
 * Placing an order.
 *
 * The browser sends SKUs, quantities and contact details. It does NOT send
 * prices: `place_order()` reads the published price inside the database and
 * computes the totals there, so a tampered request can ask for three sofas but
 * not for a sofa at three lari.
 *
 * Phone verification (§5.2) is read from the signed-in customer's profile, not
 * from the request body — a checkout cannot claim a number is verified.
 */

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export type CheckoutItem = { sku: string; quantity: number; colour?: string | null };

export type CheckoutContact = {
  name: string;
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  note?: string;
  /**
   * How the customer intends to pay. 'BOG' only records the INTENTION — the
   * order is still created UNPAID and nothing is charged here; the payment is
   * opened afterwards (`payments/start.ts`) and settled by the bank's
   * callback. An order whose card is never completed stays exactly as useful
   * as every cash order this shop has always taken.
   */
  paymentMethod?: "CASH" | "BOG";
};

export type PlacedOrder = {
  order_id: string;
  order_number: string;
  subtotal: number;
  delivery_cost: number;
  total: number;
};

export type CheckoutResult =
  | { ok: true; order: PlacedOrder }
  /** `shortage` is set when stock, not the request, was the problem (§20) */
  /** `needsPhone` is set when only an unverified number stands in the way (§5.2) */
  | {
      ok: false;
      error: string;
      shortage?: AvailabilityRow;
      needsPhone?: boolean;
      /** the database's own words, when nothing recognised the failure (§45) */
      unexpected?: string;
    };



export async function placeOrder(
  items: CheckoutItem[],
  contact: CheckoutContact,
): Promise<CheckoutResult> {
  if (!URL_ || !ANON) return { ok: false, error: "საცავი არ არის კონფიგურირებული." };

  // who is ordering, and has that person's number ever been verified?
  let customerId: string | null = null;
  let phoneVerifiedAt: string | null = null;
  try {
    const supabase = await supabaseServer();
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      customerId = data.user.id;
      const { data: profile } = await supabase
        .from("customers")
        .select("phone,phone_verified_at")
        .eq("id", data.user.id)
        .maybeSingle();
      const p = profile as { phone: string | null; phone_verified_at: string | null } | null;
      // only counts when the verified number is the one being ordered with
      if (p?.phone_verified_at && p.phone && p.phone.replace(/\D/g, "") === contact.phone.replace(/\D/g, "")) {
        phoneVerifiedAt = p.phone_verified_at;
      }
    }
  } catch {
    // an unreadable session just means a guest order
  }

  // §5.2: a signed-in customer orders with a verified number. Inert until an
  // SMS provider exists, because until then nobody can verify at all — see
  // `phone-gate.ts` for why that is a rule rather than an omission.
  const gate = phoneGate({
    smsConfigured: SMS_CONFIGURED,
    signedIn: customerId !== null,
    phoneVerifiedAt,
  });
  if (!gate.allowed) return { ok: false, error: gate.message, needsPhone: true };

  const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data, error } = await anon.rpc("place_order", {
    p_items: items.map((i) => ({
      sku: String(i.sku),
      quantity: Math.max(1, Math.min(Math.trunc(i.quantity) || 1, 99)),
      colour: i.colour ?? null,
    })),
    p_contact: {
      name: contact.name,
      phone: contact.phone,
      email: contact.email ?? null,
      address: contact.address ?? null,
      city: contact.city ?? null,
      note: contact.note ?? null,
      payment_method: contact.paymentMethod === "BOG" ? "BOG" : "CASH",
    },
    p_customer: customerId,
    p_phone_verified_at: phoneVerifiedAt,
  });

  if (error) {
    // §20/§21: losing the last unit between the basket's check and this
    // transaction is an ordinary outcome, and it has to say which product
    const shortage = parseShortage(error.message);
    if (shortage) {
      return { ok: false, error: shortageText(shortage), shortage };
    }
    const refusal = refusalFor(error.message);
    if (refusal) return { ok: false, error: refusal };

    // nothing recognised it: a broken function, a permission change, a
    // database that cannot be reached. The customer gets a sentence; the
    // owner has to get more than a line in a log stream nobody can read.
    return {
      ok: false,
      error: "შეკვეთა ვერ გაფორმდა — სცადეთ თავიდან.",
      unexpected: error.message.slice(0, 300),
    };
  }
  return { ok: true, order: data as PlacedOrder };
}
