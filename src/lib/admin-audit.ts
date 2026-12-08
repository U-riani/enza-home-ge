import "server-only";
import { insertAdmin } from "@/lib/admin-db";

/**
 * „Who changed this, and when" — for the writes that were not recording it.
 *
 * MEASURED in the panel audit: prices, orders, stock adjustments, products and
 * staff all recorded their actor, while four writes did not — the Excel
 * Product Master (attributed to the literal `"admin"` while `gate.by` sat
 * unused one line away), a sales request's status, a warehouse's „sells
 * online" switch, and a replaced banner. Three of those decide what the shop
 * sells or what a customer was told.
 *
 * A trail entry must never fail the thing it describes: the write already
 * happened, and losing the note is better than undoing it. So every call here
 * swallows its own error — the same contract `products-admin.ts` already uses.
 */
export async function recordAdminAction(input: {
  /**
   * `price` since 2026-11-21: a hand-corrected price publishes a version, and
   * `price_versions` records that A version was published — not which SKU
   * moved from what to what. The trail needs the row, not the file.
   */
  entityType: "request" | "warehouse" | "media" | "master-import" | "price";
  entityId: string;
  action: string;
  by: string;
  field?: string;
  from?: string | null;
  to?: string | null;
  reason?: string;
}): Promise<void> {
  try {
    await insertAdmin("audit_log", {
      entity_type: input.entityType,
      entity_id: input.entityId.slice(0, 200),
      action: input.action.slice(0, 40),
      field: input.field?.slice(0, 80) ?? null,
      old_value: input.from?.slice(0, 400) ?? null,
      new_value: input.to?.slice(0, 400) ?? null,
      changed_by: input.by.slice(0, 120),
      reason: input.reason?.slice(0, 400) ?? null,
    });
  } catch {
    // the change itself is done; the note is not worth failing it for
  }
}
