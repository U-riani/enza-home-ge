import "server-only";
import { rpcAdmin, selectAdmin } from "@/lib/admin-db";

/** Promotions and settings for the admin screen (§6). */

export type PromotionRow = {
  id: string;
  code: string;
  title_ka: string;
  body_ka: string | null;
  discount_percent: number | null;
  discount_amount: string | null;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  placements: string[];
  updated_at: string;
};

export type SettingRow = {
  key: string;
  value: number | string;
  is_public: boolean;
  note: string | null;
  updated_at: string;
  updated_by: string | null;
};

export function listPromotions() {
  return selectAdmin<PromotionRow[]>("promotions?select=*&order=created_at.desc");
}

export function listSettings() {
  return selectAdmin<SettingRow[]>("website_settings?select=*&order=key");
}

export function savePromotion(payload: Record<string, unknown>, by: string) {
  return rpcAdmin<string>("save_promotion", { p: payload, p_by: by });
}

export function saveSetting(key: string, value: unknown, by: string) {
  return rpcAdmin("set_website_setting", { p_key: key, p_value: value, p_by: by });
}

export function promotionHistory(limit = 30) {
  return selectAdmin<
    { entity_id: string; field: string | null; old_value: string | null;
      new_value: string | null; changed_by: string | null; changed_at: string }[]
  >(
    `audit_log?entity_type=in.(promotion,setting)&select=entity_id,field,old_value,new_value,changed_by,changed_at` +
      `&order=changed_at.desc&limit=${limit}`,
  );
}
