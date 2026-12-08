import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { AvailabilityRow } from "@/lib/cart-availability";

/**
 * Asking the database what the basket can have (§20).
 *
 * Goes through `check_cart_availability`, which is SECURITY DEFINER: the
 * stock tables stay unreadable with the anon key, and the answer carries no
 * warehouse or reservation detail — only the figure for the SKUs asked about.
 */

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export async function checkCartAvailability(
  items: { sku: string; quantity: number }[],
): Promise<AvailabilityRow[] | null> {
  if (!URL_ || !ANON || items.length === 0) return null;
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data, error } = await anon.rpc("check_cart_availability", {
    p_items: items.map((i) => ({
      sku: String(i.sku),
      quantity: Math.max(1, Math.min(Math.trunc(i.quantity) || 1, 99)),
    })),
  });
  // a failed check must not block a checkout: §21 accepts that stock moves,
  // and `place_order` checks again inside the transaction anyway
  if (error) return null;
  return data as AvailabilityRow[];
}
