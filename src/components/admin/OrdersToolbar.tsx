"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ORDER_STATUSES, ORDER_STATUS_LABEL } from "@/lib/order-types";

/**
 * Finding one order (owner's item 2).
 *
 * The filter lives in the URL rather than in component state, so a search can
 * be bookmarked, reloaded and sent to a colleague — „open this and you'll see
 * what I'm looking at" is most of what an order screen is for.
 */
export function OrdersToolbar({ total, shown }: { total: number | null; shown: number }) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const status = params.get("status") ?? "ALL";

  const go = (next: Record<string, string>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    // any change to the filter starts at the first page: staying on page 4 of
    // a search that now has two results shows an empty screen
    p.delete("page");
    router.push(`/admin/orders${p.toString() ? `?${p}` : ""}`);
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
            placeholder="ENZ-10042 · ტელეფონი · სახელი · APEX"
            className="h-9 w-72 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
          />
        </label>
        <button type="submit" className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[11px]">
          ძებნა
        </button>
        {(params.get("q") || status !== "ALL") && (
          <button
            type="button"
            onClick={() => { setQ(""); go({ q: "", status: "" }); }}
            className="text-[11px] font-light underline underline-offset-2 text-black/60"
          >
            ფილტრის მოხსნა
          </button>
        )}
        <span className="ml-auto text-[12px] font-light text-black/60">
          {total === null ? `ნაჩვენებია ${shown}` : <>ნაპოვნია <strong className="font-medium text-black">{total}</strong> · ნაჩვენებია {shown}</>}
        </span>
      </form>

      <div className="flex flex-wrap gap-1">
        <button
          onClick={() => go({ status: "" })}
          className={`border px-2 py-1 text-[11px] ${
            status === "ALL" ? "border-black font-medium" : "border-line-strong font-light text-black/70"
          }`}
        >
          ყველა
        </button>
        {ORDER_STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => go({ status: s })}
            className={`border px-2 py-1 text-[11px] ${
              status === s ? "border-black font-medium" : "border-line-strong font-light text-black/70"
            }`}
          >
            {ORDER_STATUS_LABEL[s]}
          </button>
        ))}
      </div>
    </div>
  );
}
