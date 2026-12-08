import "server-only";
import { supabaseServer } from "@/lib/auth/server";

/**
 * A customer's own orders (§35, §36).
 *
 * The database was built for this on day one — `orders_own_select` and
 * `order_items_own_select` let a signed-in customer read exactly their own
 * rows, and the grants are in place — but nothing ever asked. A shop where
 * someone places an order, is shown a number once, and can never look at it
 * again is a shop that will be asked on the phone instead.
 *
 * READ WITH THE CUSTOMER'S OWN SESSION, never the service role. The policy is
 * `auth.uid() = customer_id`, so the database decides what this person may
 * see; nothing here filters by hand, and a bug in this file cannot leak
 * somebody else's order.
 *
 * The figures are the ones stored at purchase (§36), not today's price list:
 * what the customer agreed to is what they are shown.
 */

export type CustomerOrderItem = {
  id: string;
  sku_at_purchase: string;
  product_name_at_purchase: string;
  colour: string | null;
  /**
   * Which size was bought (0041), as the shop showed it that day.
   *
   * NULL for the greater part of the catalogue, which has no size at
   * all — and for every order placed before 2026-12-02, when nothing
   * recorded it.
   */
  size_at_purchase: string | null;
  quantity: number;
  unit_price_at_purchase: number;
  /**
   * The price agreed with this customer on the telephone (0037), or null.
   *
   * 🔴 THE CUSTOMER HAS TO SEE THE FIGURE THEY AGREED TO. Without this the
   * account page quoted `unit_price_at_purchase` — the catalogue price — so
   * someone who settled at 90 would read „100" on their own order beside a
   * total of 90 and have every reason to doubt both.
   */
  agreed_unit_price: number | null;
  line_total: number;
  status: string;
};

export type CustomerOrder = {
  id: string;
  order_number: string;
  status: string;
  created_at: string;
  subtotal: number;
  delivery_cost: number;
  discount: number;
  total: number;
  currency: string;
  payment_method: string;
  delivery_city: string | null;
  delivery_address: string | null;
  cancelled_reason: string | null;
  order_items: CustomerOrderItem[];
};

const COLUMNS =
  "id,order_number,status,created_at,subtotal,delivery_cost,discount,total,currency," +
  "payment_method,delivery_city,delivery_address,cancelled_reason," +
  "order_items(id,sku_at_purchase,product_name_at_purchase,colour,size_at_purchase,quantity," +
  "unit_price_at_purchase,agreed_unit_price,line_total,status)";

/**
 * The newest orders first. An unreachable database returns an empty list
 * rather than throwing: the rest of the account page still works, and a
 * customer with no orders and a customer whose list failed to load are told
 * apart by the caller, not here.
 */
export async function customerOrders(limit = 20): Promise<CustomerOrder[] | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("orders")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return null;
  return (data ?? []) as unknown as CustomerOrder[];
}
