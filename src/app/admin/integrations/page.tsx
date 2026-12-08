import { ADMIN_DB_READY } from "@/lib/admin-db";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { integrationTypes, listIntegrationLogs } from "@/lib/finance-admin";
import { syncHealth } from "@/lib/stock-admin";
import { SyncHealthStrip } from "@/components/admin/SyncHealthStrip";
import {
  Empty, Figures, FilterLinks, NotConfigured, ReadError, ScreenHead, Window, NoPermission,
} from "@/components/admin/screen";
import { windowNote } from "@/lib/finance-view";
import { SYNC_STATUS_LABEL } from "@/lib/stock-sync-codes";

export const dynamic = "force-dynamic";

/**
 * The integration journal (§31.14, §45).
 *
 * The stock screen shows the last five runs, which answers "did last night
 * work". This answers the other question — "how often does it not" — and it
 * is the only place a failed run from a fortnight ago can still be read.
 */
export default async function AdminIntegrations({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "integrations.view")) return <NoPermission />;

  if (!ADMIN_DB_READY) return <NotConfigured />;

  const { type = "" } = await searchParams;
  const [{ rows, total, error }, types, health] = await Promise.all([
    listIntegrationLogs(type || null),
    integrationTypes(),
    syncHealth(),
  ]);

  const failed = rows.filter((r) => r.status === "FAILED" || r.status === "PARTIAL").length;
  const received = rows.reduce((n, r) => n + r.records_received, 0);
  const lastSuccess = rows.find((r) => r.status === "SUCCESS");

  const duration = (r: (typeof rows)[number]) => {
    if (!r.finished_at) return "—";
    const ms = new Date(r.finished_at).getTime() - new Date(r.started_at).getTime();
    return ms < 1000 ? `${ms} მწმ` : `${(ms / 1000).toFixed(1)} წმ`;
  };

  return (
    <div className="space-y-6">
      <ScreenHead
        title="ინტეგრაციის ჟურნალი"
        lead="APEX-თან ყოველი გაშვება: როდის დაიწყო, რამდენი ხაზი მოვიდა, რამდენი ჩაიწერა
              და რა ჩავარდა. სიმულაცია ჟურნალში არ ჩანს — გაშვება, რომელიც არ მოხდა, ჩანაწერი არ არის."
      />

      <SyncHealthStrip health={health} />

      {types.length > 1 && (
        <FilterLinks
          base="/admin/integrations"
          param="type"
          active={type}
          options={[["", "ყველა"], ...types.map((t) => [t, t] as [string, string])]}
        />
      )}

      <Figures
        cells={[
          ["სულ გაშვება", total ?? rows.length],
          ["პრობლემური (ნაჩვენებიდან)", failed],
          ["მიღებული ხაზი (ნაჩვენებიდან)", received],
          [
            "ბოლო წარმატება",
            lastSuccess ? new Date(lastSuccess.started_at).toLocaleString("ka-GE") : "—",
          ],
        ]}
      />
      <Window note={windowNote(rows.length, total)} />
      <ReadError error={error} />

      {rows.length === 0 ? (
        <Empty text="გაშვების ჩანაწერი ჯერ არ არის — პირველი სინქრონიზაცია თავად დაწერს." />
      ) : (
        <div className="border border-line">
          <ul className="divide-y divide-line text-[12px]">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
                <span className="font-medium">{r.integration_type}</span>
                <span className="text-black/55">
                  {new Date(r.started_at).toLocaleString("ka-GE")}
                </span>
                <span className="text-black/55">{duration(r)}</span>
                <span
                  className={
                    r.status === "SUCCESS" ? "text-[#1b7a3d]"
                      : r.status === "FAILED" ? "text-sale" : "text-[#9a6b00]"
                  }
                >
                  {SYNC_STATUS_LABEL[r.status] ?? r.status}
                </span>
                <span className="font-light text-black/65">
                  მიღებული {r.records_received.toLocaleString("ka-GE")} · ახალი{" "}
                  {r.records_inserted.toLocaleString("ka-GE")} · განახლებული{" "}
                  {r.records_updated.toLocaleString("ka-GE")} · შეცდომა{" "}
                  {r.records_failed.toLocaleString("ka-GE")}
                </span>
                {r.error_message && (
                  <span className="w-full text-[11px] text-sale">{r.error_message}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
