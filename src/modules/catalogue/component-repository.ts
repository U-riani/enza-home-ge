import "server-only";
import { rpcAdmin } from "@/lib/admin-db";
import type { Component, ComponentDraft, ErpItem } from "./components";
export function getDraft(sku: string) {
  return rpcAdmin<ComponentDraft | null>("get_component_draft", { p_sku: sku });
}
export function searchErpItems(query: string) {
  return rpcAdmin<ErpItem[]>("search_erp_items", { p_query: query });
}
export function saveDraft(sku: string, revision: number, components: Component[], by: string) {
  return rpcAdmin<ComponentDraft>("save_component_draft", {
    p_sku: sku, p_revision: revision, p_components: components, p_by: by,
  });
}

export const ERP_GROUP_FIELDS = ["internal_code","secondary_barcode","master_product_id"] as const;
export type ErpGroupField = typeof ERP_GROUP_FIELDS[number];
export function isErpGroupField(value: string): value is ErpGroupField {
  return ERP_GROUP_FIELDS.some(field => field === value);
}
export function searchErpGroup(field: ErpGroupField, code: string) {
  return rpcAdmin<ErpItem[]>("search_erp_group", {p_field:field,p_code:code});
}
