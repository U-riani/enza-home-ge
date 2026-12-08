import type { Permission } from "@/lib/admin-roles";

/**
 * WHICH TABLES THE ADMIN EXPORTS, and under which permission.
 *
 * Split from `admin-export.ts` because that file is `server-only` — it holds
 * the database reads — while this is the list a test has to be able to
 * import. `tests/export-permissions.test.ts` checks every entry against the
 * permission the SCREEN that shows the same table requires, which is the one
 * thing `tests/admin-guards.sh` cannot check for a route that serves eleven
 * tables behind one computed permission.
 */

export type ExportId =
  | "orders" | "order-items" | "requests"
  | "payments" | "returns" | "refunds"
  | "customers" | "history" | "products" | "stock" | "coverage";

export type Spec = {
  /** the sheet name, and the name of the file */
  label: string;
  permission: Permission;
  /** a PostgREST path, or a loader supplied by the server module */
  path?: string;
  /** must end in a unique column — `selectAllAdmin` pages by offset */
  order?: string;
  /** set in `admin-export.ts` for the tables that are assembled rather than read */
  load?: () => Promise<Record<string, unknown>[]>;
};

export const EXPORTS: Record<ExportId, Spec> = {
  orders: {
    label: "შეკვეთები",
    permission: "orders.view",
    path: "orders?select=order_number,created_at,status,payment_method,payment_status,"
      + "contact_name,phone,email,delivery_city,delivery_address,note,"
      + "subtotal,delivery_cost,total,apex_order_number,consultant_name,"
      + "consultant_email,cancelled_reason",
    order: "created_at.desc,id",
  },
  /**
   * 🔴 READ FROM `v_order_items_priced`, NOT FROM THE TABLE (0037). The owner
   * asked for the original price, the agreed price and the difference to be
   * visible in the spreadsheet; computing a discount in Excel from two columns
   * is where a report starts disagreeing with the database. The view does the
   * arithmetic once, in the place that owns the figures.
   */
  "order-items": {
    label: "პოზიციები",
    permission: "orders.view",
    path: "v_order_items_priced?select=order_number,order_status,created_at,"
      + "sku_at_purchase,product_name_at_purchase,apex_product_code,colour,size_at_purchase,quantity,"
      + "original_unit_price,agreed_unit_price,effective_unit_price,"
      + "discount_amount,discount_percent,line_total,status,"
      + "agreed_price_at,agreed_price_by,agreed_price_reason",
    order: "created_at.desc,id",
  },
  requests: {
    label: "მოთხოვნები",
    permission: "requests.view",
    path: "special_order_requests?select=*",
    order: "created_at.desc,id",
  },
  payments: {
    label: "გადახდები",
    permission: "finance.view",
    path: "payments?select=created_at,paid_at,amount,provider,provider_reference,status,"
      + "orders(order_number,contact_name)",
    order: "created_at.desc,id",
  },
  returns: {
    label: "დაბრუნებები",
    permission: "finance.view",
    path: "returns?select=created_at,status,reason,processed_by,"
      + "orders(order_number,contact_name),"
      + "return_items(quantity,unit_price,line_total,"
      + "order_items(sku_at_purchase,product_name_at_purchase))",
    order: "created_at.desc,id",
  },
  refunds: {
    label: "თანხის დაბრუნება",
    permission: "finance.view",
    path: "refunds?select=created_at,amount,method,status,reason,orders(order_number,contact_name)",
    order: "created_at.desc,id",
  },
  customers: {
    label: "მომხმარებლები",
    permission: "customers.view",
    path: "v_admin_customers?select=*",
    order: "created_at.desc,id",
  },
  history: {
    label: "ცვლილებების ისტორია",
    permission: "history.view",
    path: "v_admin_history?select=*",
    order: "changed_at.desc,id",
  },
  stock: {
    label: "მარაგი",
    permission: "stock.view",
    path: "v_website_stock?select=*",
    // `inventory_id` last, because `selectAllAdmin` pages by offset and an
    // order without a unique tiebreaker silently drops and repeats rows —
    // this view can hold 10,000+ of them, well past PostgREST's 1,000 page
    order: "sku,warehouse_name,inventory_id",
  },
  products: {
    label: "პროდუქტები",
    permission: "catalogue.view",
  },
  coverage: {
    label: "ERP-ის დაფარვა",
    permission: "catalogue.view",
  },
};

