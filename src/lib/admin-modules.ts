import "server-only";
import { selectAdmin } from "@/lib/admin-db";

/** Customers, history and the dashboard figures (§31.1, §31.4, §31.12, §31.13). */

export type AdminCustomer = {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  phone_verified_at: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  provider: string | null;
  orders_count: number;
  orders_total: string | null;
  addresses_count: number;
};

export type HistoryRow = {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  changed_by: string | null;
  reason: string | null;
  changed_at: string;
  subject: string | null;
  /** for an order: the consultant it is assigned to NOW (0032) */
  consultant: string | null;
};

export type DashboardFigures = {
  products_total: number;
  products_visible: number;
  products_with_apex_code: number;
  prices_active: number;
  orders_total: number;
  orders_new: number;
  requests_total: number;
  requests_new: number;
  customers_total: number;
  customers_verified: number;
  inventory_rows: number;
  last_apex_sync: string | null;
  promotions_active: number;
};

export function dashboardFigures() {
  return selectAdmin<DashboardFigures[]>("v_admin_dashboard?select=*").then((r) => r[0] ?? null);
}

export function listCustomers(search: string | null, limit = 100) {
  const parts = ["v_admin_customers?select=*", "order=created_at.desc", `limit=${limit}`];
  if (search && search.trim()) {
    const q = encodeURIComponent(`*${search.trim().replace(/[(),*"\\]/g, "")}*`);
    parts.push(`or=(email.ilike.${q},phone.ilike.${q},first_name.ilike.${q},last_name.ilike.${q})`);
  }
  return selectAdmin<AdminCustomer[]>(parts.join("&"));
}

/** §31.12 and §31.13 are one trail with a filter, not two tables. */
export function listHistory(entityType: string | null, limit = 200) {
  const parts = ["v_admin_history?select=*", "order=changed_at.desc", `limit=${limit}`];
  if (entityType) parts.push(`entity_type=eq.${encodeURIComponent(entityType)}`);
  return selectAdmin<HistoryRow[]>(parts.join("&"));
}
