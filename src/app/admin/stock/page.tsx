import { ExportButton } from "@/components/admin/ExportButton";
import { TemplateDownload } from "@/components/admin/TemplateDownload";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { read, firstError } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import {
  listStock, listWarehouses, recentIntegrationLogs, releaseCandidates, stockSummary,
  syncHealth,
  lastHealthCheckAt,
} from "@/lib/stock-admin";
import { assessWatchdog } from "@/lib/stock-health";
import { SyncHealthStrip } from "@/components/admin/SyncHealthStrip";
import { StockTable } from "@/components/admin/StockTable";
import { WarehousePanel } from "@/components/admin/WarehousePanel";
import { StockSyncPanel } from "@/components/admin/StockSyncPanel";
import { ReleasePanel } from "@/components/admin/ReleasePanel";

export const dynamic = "force-dynamic";

/**
 * Live Stock (§32).
 *
 * Built before the APEX integration so the model can be exercised with manual
 * numbers: the warehouses, the reservations and the corrections are all
 * website-side, and the sync will only ever fill the APEX column.
 */
export default async function AdminStock({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "stock.view")) return <NoPermission />;

  if (!ADMIN_DB_READY) {
    return (
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">წაკითხვა არ არის კონფიგურირებული.</p>
        <p className="mt-2 text-black/70">
          დაამატეთ <code className="bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> Vercel-ში.
        </p>
      </div>
    );
  }

  const { q = "" } = await searchParams;
  const [summaryRead, warehousesRead, rowsRead, logsRead, pendingRead, health, lastCheck] =
    await Promise.all([
      read(stockSummary(), null),
      read(listWarehouses(), []),
      read(listStock(q || null), []),
      read(recentIntegrationLogs(5), []),
      // the view arrives with 0018; an older database must not blank the screen
      read(releaseCandidates(), []),
      syncHealth(),
      lastHealthCheckAt(),
    ]);
  const summary = summaryRead.value;
  const warehouses = warehousesRead.value;
  const rows = rowsRead.value;
  const logs = logsRead.value;
  const pending = pendingRead.value;
  /**
   * An empty stock screen is the most expensive empty screen in the panel:
   * it is read as „there is nothing on the shelf", and someone acts on it.
   */
  const failure = firstError(summaryRead, warehousesRead, rowsRead, logsRead, pendingRead);

  return (
    <div className="space-y-6">
      {failure && <ReadFailure what="მარაგი" error={failure} />}

      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-[20px] font-semibold">მარაგი (Live Stock)</h1>
          <ExportButton table="stock" />
        </div>
        <p className="mt-1 text-[13px] font-light text-black/60">
          APEX-ის რაოდენობა, ვებსაიტის რეზერვები და ხელით კორექტირება — ცალ-ცალკე,
          როგორც სპეციფიკაცია მოითხოვს.
        </p>
      </div>

      <SyncHealthStrip health={health} watchdog={assessWatchdog(new Date(), lastCheck)} />

      <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-5">
        <Stat label="მარაგის ჩანაწერი" value={summary?.inventory_rows ?? 0} />
        <Stat label="ონლაინ საწყობი" value={summary?.sellable_warehouses ?? 0} />
        <Stat label="ღია რეზერვი" value={summary?.open_reservations ?? 0} />
        <Stat label="ხელით შესწორებული" value={summary?.adjusted_rows ?? 0} />
        <div className="bg-white px-4 py-3">
          <p className="text-[11px] font-light uppercase tracking-[0.04em] text-black/55">ბოლო სინქრონიზაცია</p>
          <p className="text-[13px] font-medium">
            {summary?.last_sync
              ? new Date(summary.last_sync).toLocaleString("ka-GE")
              : "ჯერ არ ყოფილა"}
          </p>
        </div>
      </div>

      <WarehousePanel warehouses={warehouses} />

      <TemplateDownload kind="stock-feed" />

      <StockSyncPanel
        warehouses={warehouses.map((w) => ({
          apex_warehouse_code: w.apex_warehouse_code,
          name: w.name,
          is_sellable_online: w.is_sellable_online,
        }))}
      />

      <ReleasePanel
        candidates={pending.map((c) => ({
          reservation_id: c.reservation_id,
          order_number: c.order_number,
          order_status: c.order_status,
          apex_order_number: c.apex_order_number,
          sku: c.sku,
          name_ka: c.name_ka,
          warehouse_name: c.warehouse_name,
          quantity: c.quantity,
          apex_quantity_at_pending: c.apex_quantity_at_pending,
          apex_quantity_now: c.apex_quantity_now,
          last_apex_sync_at: c.last_apex_sync_at,
          is_releasable: c.is_releasable,
          blocked_by: c.blocked_by,
        }))}
      />

      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="SKU, დასახელება ან APEX კოდი"
          className="h-9 w-full max-w-[320px] border border-line-strong px-3 text-[12px] outline-none focus:border-black"
        />
        <button type="submit" className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px]">ძებნა</button>
      </form>

      <StockTable rows={rows} />

      <div className="border border-line">
        <div className="border-b border-line bg-surface px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.04em]">
          ინტეგრაციის ჟურნალი (§45)
        </div>
        {logs.length === 0 ? (
          <p className="px-4 py-6 text-center text-[12px] font-light text-black/55">
            ჩანაწერი ჯერ არ არის — პირველი სინქრონიზაცია თავად დაწერს.
          </p>
        ) : (
          <ul className="divide-y divide-line text-[12px]">
            {logs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
                <span className="font-medium">{l.integration_type}</span>
                <span className="text-black/55">{new Date(l.started_at).toLocaleString("ka-GE")}</span>
                <span className={l.status === "SUCCESS" ? "text-[#1b7a3d]" : l.status === "FAILED" ? "text-sale" : "text-[#9a6b00]"}>
                  {l.status}
                </span>
                <span className="font-light text-black/60">
                  მიღებული {l.records_received} · ახალი {l.records_inserted} · განახლებული {l.records_updated} · შეცდომა {l.records_failed}
                </span>
                {l.error_message && <span className="w-full text-sale">{l.error_message}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-white px-4 py-3">
      <p className="text-[11px] font-light uppercase tracking-[0.04em] text-black/55">{label}</p>
      <p className="text-[18px] font-semibold">{value.toLocaleString("ka-GE")}</p>
    </div>
  );
}
