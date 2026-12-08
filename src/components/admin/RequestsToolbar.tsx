"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { REQUEST_STATUSES, STATUS_LABEL } from "@/lib/request-types";

/**
 * Finding one lead.
 *
 * „Which requests still need answering" is the question this screen is opened
 * with every morning, so it is a button rather than something to work out by
 * reading a table. The filter lives in the URL, so an answer can be reloaded
 * and sent to whoever is making the calls.
 */
export function RequestsToolbar({ total, shown }: { total: number | null; shown: number }) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const status = params.get("status") ?? "ALL";
  const openOnly = params.get("open") === "1";

  const go = (next: Record<string, string>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    p.delete("page"); // a new filter starts at its own first page
    router.push(`/admin/requests${p.toString() ? `?${p}` : ""}`);
  };

  return (
    <div className="space-y-3">
      <form
        onSubmit={(e) => { e.preventDefault(); go({ q }); }}
        className="flex flex-wrap items-end gap-2"
      >
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">ძებნა</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="EH-4K5XHR · სახელი · ტელეფონი"
            className="h-9 w-64 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
          />
        </label>
        <button type="submit" className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[11px]">
          ძებნა
        </button>
        <button
          type="button"
          onClick={() => go({ open: openOnly ? "" : "1", status: "" })}
          className={`h-9 border px-3 text-[11px] ${
            openOnly ? "border-black font-medium" : "border-line-strong font-light text-black/70"
          }`}
        >
          პასუხის მოლოდინში
        </button>
        {(params.get("q") || status !== "ALL" || openOnly) && (
          <button
            type="button"
            onClick={() => { setQ(""); go({ q: "", status: "", open: "" }); }}
            className="text-[11px] font-light underline underline-offset-2 text-black/60"
          >
            ფილტრის მოხსნა
          </button>
        )}
        <span className="ml-auto text-[12px] font-light text-black/60">
          {total === null
            ? `ნაჩვენებია ${shown}`
            : <>ნაპოვნია <strong className="font-medium text-black">{total}</strong> · ნაჩვენებია {shown}</>}
        </span>
      </form>

      <div className="flex flex-wrap gap-1">
        <button
          onClick={() => go({ status: "", open: "" })}
          className={`border px-2 py-1 text-[11px] ${
            status === "ALL" && !openOnly
              ? "border-black font-medium" : "border-line-strong font-light text-black/70"
          }`}
        >
          ყველა
        </button>
        {REQUEST_STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => go({ status: s, open: "" })}
            className={`border px-2 py-1 text-[11px] ${
              status === s ? "border-black font-medium" : "border-line-strong font-light text-black/70"
            }`}
          >
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>
    </div>
  );
}
