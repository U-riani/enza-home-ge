"use client";

import { useState } from "react";
import { AdminButton } from "./ui/primitives";
import type { ExportId } from "@/lib/export-tables";

/**
 * „Excel-ში ჩამოტვირთვა" — the one way a table leaves this panel.
 *
 * A fetch rather than a plain link, for one reason: a link to a route that
 * refuses — too many rows, a database that did not answer — navigates the
 * owner away from the screen to a page containing an error sentence, and the
 * table they were looking at is gone. This keeps them where they are and puts
 * the reason next to the button.
 *
 * It is a client component so it can do that, and it carries no data: the
 * file is built on the server, from the whole table rather than the window on
 * screen.
 */
export function ExportButton({
  table,
  label = "Excel-ში ჩამოტვირთვა",
  modern = false,
}: {
  table: ExportId;
  label?: string;
  modern?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/export?table=${encodeURIComponent(table)}`);
      if (!res.ok) {
        setError((await res.text()) || "ექსპორტი ვერ მოხერხდა.");
        return;
      }
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1]
        ?? `enza-${table}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // the object URL holds the whole file in memory until it is released
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {modern ? <AdminButton icon="download" onClick={() => void run()} disabled={busy}>{busy ? "მზადდება…" : label}</AdminButton> : <button
        onClick={() => void run()}
        disabled={busy}
        className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
      >
        {busy ? "მზადდება…" : label}
      </button>}
      {error && <span className="text-[11px] text-sale">{error}</span>}
    </span>
  );
}
