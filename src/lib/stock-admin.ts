import "server-only";
import { insertAdmin, rpcAdmin, selectAdmin, updateAdmin } from "@/lib/admin-db";
import { assessSync, type SyncHealth } from "@/lib/stock-health";

/**
 * The Live Stock screen's data (§32) and the manual adjustment behind it (§33).
 *
 * Everything here reads `v_website_stock`, which is where the §12 formula
 * lives. Nothing in this module recomputes availability: a second
 * implementation of that sum is a second answer to "how many can we sell",
 * and the one on screen would be the one that drifts.
 */

export type StockRow = {
  inventory_id: string;
  product_id: string;
  sku: string;
  name_ka: string;
  apex_product_code: string | null;
  warehouse_id: string;
  apex_warehouse_code: string;
  warehouse_name: string;
  is_sellable_online: boolean;
  apex_quantity: number;
  manual_adjustment: number;
  reserved_active: number;
  reserved_pending_apex: number;
  available_quantity: number;
  last_apex_sync_at: string | null;
};

export type Warehouse = {
  id: string;
  apex_warehouse_code: string;
  name: string;
  is_sellable_online: boolean;
  is_active: boolean;
};

export type IntegrationLog = {
  id: string;
  integration_type: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  records_received: number;
  records_inserted: number;
  records_updated: number;
  records_failed: number;
  error_message: string | null;
};

export function listWarehouses() {
  return selectAdmin<Warehouse[]>("warehouses?select=*&order=name");
}

export function createWarehouse(code: string, name: string, sellable: boolean) {
  return insertAdmin<Warehouse[]>(
    "warehouses",
    {
      apex_warehouse_code: code.trim().slice(0, 60),
      name: name.trim().slice(0, 120),
      is_sellable_online: sellable,
    },
    true,
  );
}

export function setWarehouseSellable(id: string, sellable: boolean) {
  return updateAdmin(`warehouses?id=eq.${id}`, { is_sellable_online: sellable });
}

/**
 * Stock rows for the screen.
 *
 * `search` matches SKU or APEX code exactly-ish and the name loosely — an
 * admin looking for one product usually has its code in hand.
 */
export function listStock(search: string | null, limit = 100) {
  const parts = [
    "v_website_stock?select=*",
    "order=sku,warehouse_name",
    `limit=${limit}`,
  ];
  if (search && search.trim()) {
    const q = encodeURIComponent(`*${search.trim().replace(/[(),*"\\]/g, "")}*`);
    parts.push(`or=(sku.ilike.${q},name_ka.ilike.${q},apex_product_code.ilike.${q})`);
  }
  return selectAdmin<StockRow[]>(parts.join("&"));
}

export type StockSummary = {
  inventory_rows: number;
  sellable_warehouses: number;
  last_sync: string | null;
  open_reservations: number;
  adjusted_rows: number;
};

export function stockSummary() {
  return selectAdmin<StockSummary[]>("v_stock_summary?select=*").then((r) => r[0] ?? null);
}

export function recentIntegrationLogs(limit = 10) {
  // syncs only: the watchdog keeps one row of its own in this table and it
  // would otherwise push a real run off this list while looking like one
  return selectAdmin<IntegrationLog[]>(
    `integration_logs?integration_type=eq.STOCK_DAILY_SYNC` +
      `&select=*&order=started_at.desc&limit=${limit}`,
  );
}

export function adjust(inventoryId: string, value: number, reason: string, by: string) {
  return rpcAdmin<number>("set_manual_adjustment", {
    p_inventory: inventoryId,
    p_value: value,
    p_reason: reason,
    p_by: by,
  });
}

export function adjustmentHistory(inventoryId: string, limit = 20) {
  return selectAdmin<
    { previous_value: number; new_value: number; reason: string; changed_by: string; created_at: string }[]
  >(
    `inventory_adjustments?inventory_id=eq.${inventoryId}` +
      `&select=previous_value,new_value,reason,changed_by,created_at&order=created_at.desc&limit=${limit}`,
  );
}

// ---------------------------------------------------------------------
// §17–§19 the daily APEX sync, and §15.3's release
// ---------------------------------------------------------------------

export type SyncResult = {
  dry_run: boolean;
  log_id: string | null;
  status: string;
  received: number;
  inserted: number;
  updated: number;
  changed: number;
  unchanged: number;
  failed: number;
  duplicates: number;
  problems: {
    row: number; product_code: string | null;
    warehouse_code: string | null; problem: string;
  }[];
  sample: {
    product_code: string; warehouse_code: string;
    from: number | null; to: number; new_row: boolean;
  }[];
};

/** A feed row as `apply_stock_sync` takes it (§17's four columns). */
export type SyncFeedRow = {
  product_code: string;
  warehouse_code: string;
  quantity: number | null;
};

/**
 * Sends a feed to the database.
 *
 * `dryRun` defaults to true here as well as in SQL: the one call that writes
 * 4,000 quantities should have to say so twice.
 */
export function applyStockSync(rows: SyncFeedRow[], by: string, dryRun = true) {
  return rpcAdmin<SyncResult>("apply_stock_sync", {
    p_rows: rows, p_by: by, p_dry_run: dryRun,
  });
}

export type ReleaseCandidate = {
  reservation_id: string;
  order_id: string;
  order_number: string;
  order_status: string;
  apex_order_number: string | null;
  sku: string;
  name_ka: string;
  warehouse_name: string;
  quantity: number;
  created_at: string;
  apex_quantity_at_pending: number | null;
  apex_quantity_now: number | null;
  apex_drop: number | null;
  last_apex_sync_at: string | null;
  is_releasable: boolean;
  blocked_by: string | null;
};

export function releaseCandidates(limit = 100) {
  return selectAdmin<ReleaseCandidate[]>(
    `v_reservation_release_candidates?select=*&order=created_at&limit=${limit}`,
  );
}

export function releaseReservations(ids: string[], by: string) {
  return rpcAdmin<{ released: number }>("release_deducted_reservations", {
    p_ids: ids, p_by: by,
  });
}

// ---------------------------------------------------------------------
// §17, §32, §45 — is the nightly sync still happening?
// ---------------------------------------------------------------------

/**
 * The health of the daily synchronisation, for the screens an admin opens.
 *
 * Reads the journal rather than the inventory's own timestamps: a run that
 * failed before writing anything leaves `last_apex_sync_at` untouched and
 * would otherwise look like success that simply changed nothing.
 */
/** The journal type the watchdog leaves exactly one row of. */
const HEALTH_CHECK_TYPE = "STOCK_HEALTH_CHECK";

/**
 * Records that the watchdog ran, replacing its previous record.
 *
 * ONE row, never a pile. The route used to write nothing at all, on the
 * grounds that "I checked and it was fine" is journal noise — which is true,
 * and which also left no way to tell a working watchdog from one that had
 * silently stopped. Keeping a single, always-current row answers that without
 * growing the journal by a row a day.
 *
 * Failing to record must never fail the check itself: the alarm it may have
 * just sent matters more than the bookkeeping.
 */
export async function recordHealthCheck(state: string): Promise<void> {
  try {
    const now = new Date().toISOString();
    const mark = {
      status: "SUCCESS",
      started_at: now,
      finished_at: now,
      error_message: `watchdog: ${state}`.slice(0, 400),
    };
    const existing = await selectAdmin<{ id: string }[]>(
      `integration_logs?integration_type=eq.${HEALTH_CHECK_TYPE}` +
        "&select=id&order=started_at.desc&limit=1",
    );
    // the same row every night, rather than one more row every night
    if (existing[0]) {
      await updateAdmin(`integration_logs?id=eq.${existing[0].id}`, mark);
    } else {
      await insertAdmin("integration_logs", {
        integration_type: HEALTH_CHECK_TYPE,
        records_received: 0,
        records_inserted: 0,
        records_updated: 0,
        records_failed: 0,
        ...mark,
      });
    }
  } catch {
    // bookkeeping only; the check's own answer has already been given
  }
}

/** When the watchdog last ran, or null if it never has. */
export async function lastHealthCheckAt(): Promise<string | null> {
  const rows = await selectAdmin<{ started_at: string }[]>(
    `integration_logs?integration_type=eq.${HEALTH_CHECK_TYPE}` +
      "&select=started_at&order=started_at.desc&limit=1",
    // honest-read-ok: unreadable means „the watchdog never ran", which raises
    // an alarm instead of hiding one
  ).catch(() => []);
  return rows[0]?.started_at ?? null;
}

// honest-read-ok: an unreadable journal becomes „never ran", which the
// watchdog treats as a problem — the safe direction for an alarm
export async function syncHealth(): Promise<SyncHealth> {
  const runs = await selectAdmin<
    { status: string; started_at: string; records_failed: number }[]
  >(
    "integration_logs?integration_type=eq.STOCK_DAILY_SYNC" +
      "&select=status,started_at,records_failed&order=started_at.desc&limit=20",
    // honest-read-ok: same direction — no journal reads as „never succeeded"
  ).catch(() => []);

  const last = runs[0] ?? null;
  const lastSuccess = runs.find((r) => r.status === "SUCCESS" || r.status === "PARTIAL") ?? null;

  return assessSync({
    now: new Date(),
    lastSuccessAt: lastSuccess?.started_at ?? null,
    lastRunAt: last?.started_at ?? null,
    lastRunStatus: last?.status ?? null,
    lastRunFailed: last?.records_failed ?? 0,
  });
}
