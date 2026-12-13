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
