"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/format";
import {
  GROUP_LABEL, PRICE_PAGE_SIZE, discountPercent, priceFilterParams, pricePages,
  validatePriceEdit, type PriceFilter, type PriceRow,
} from "@/lib/price-table";

/**
 * The price list, and correcting one row of it by hand (owner's request,
 * 2026-11-21).
 *
 * 🔴 IT SITS BELOW THE IMPORT AND CHANGES NOTHING ABOVE IT. „მიმდინარე
 * მონაცემები", the Excel upload and its two modes are untouched: this is a
 * separate section with its own URL parameters (`pq`, `pgroup`, `ppage`), so
 * paging the table cannot disturb the upload above and a filtered list can be
 * reloaded, bookmarked and sent to somebody.
 *
 * 🔴 AND A SAVE IS A PUBLISH. There is no draft state: pressing „შენახვა"
 * publishes a new price version with this row laid over the active list, and
 * the shop serves it at once. So it asks for confirmation with the exact
 * figures first — the same two-step the agreed price on an order uses, for the
 * same reason.
 */

const money = (v: number | null) => (v === null ? "—" : formatMoney(v));

export function PriceTable({
  rows, total, filter, priceError, canEdit,
}: {
  rows: PriceRow[];
  total: number;
  filter: PriceFilter;
  priceError: string | null;
  /** `pricing.publish` — a viewer sees the figures and no inputs */
  canEdit: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(filter.query);
  const [editing, setEditing] = useState<string | null>(null);
  const [price, setPrice] = useState("");
  const [oldPrice, setOldPrice] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const go = (override: Partial<PriceFilter>) =>
    router.push(`/admin/pricing${priceFilterParams(filter, { page: 1, ...override })}#prices`);

  const open = (row: PriceRow) => {
    setEditing(row.sku);
    setPrice(row.price === null ? "" : String(row.price));
    setOldPrice(row.oldPrice === null ? "" : String(row.oldPrice));
    setConfirming(false);
    setError(null);
    setDone(null);
  };

  const save = async (row: PriceRow) => {
    const checked = validatePriceEdit(price, oldPrice);
    if (!checked.ok) { setError(checked.error); setConfirming(false); return; }
    if (!confirming) { setConfirming(true); setError(null); return; }

    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/pricing/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: row.sku,
          price: checked.value.price,
          oldPrice: checked.value.oldPrice,
          reason: "ხელით კორექტირება პანელიდან",
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean; error?: string; note?: string | null; kept?: number;
      };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); setConfirming(false); return; }
      setDone(
        `${row.sku}: ${money(checked.value.price)}`
        + (checked.value.oldPrice !== null ? ` (იყო ${money(checked.value.oldPrice)})` : "")
        + ` · დანარჩენი ${data.kept ?? 0} ფასი უცვლელია.`
        + (data.note ? ` ${data.note}` : ""),
      );
      setEditing(null);
      setConfirming(false);
      router.refresh();
    } catch {
      setError("ვერ შეინახა — კავშირი ვერ დამყარდა.");
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  const pages = pricePages(total);
  const from = total === 0 ? 0 : (filter.page - 1) * PRICE_PAGE_SIZE + 1;
  const to = Math.min(filter.page * PRICE_PAGE_SIZE, total);

  return (
    <section id="prices" className="space-y-3 border-t border-line pt-6">
      <div>
        <h2 className="text-[15px] font-semibold">პროდუქტების ფასები</h2>
        <p className="mt-1 text-[12px] font-light leading-5 text-black/60">
          მოძებნეთ SKU-თი, დასახელებით ან შტრიხკოდით. ფასის შეცვლა ქვეყნდება
          მაშინვე — დანარჩენი პროდუქტების ფასები უცვლელი რჩება.
        </p>
      </div>

      {priceError && (
        <p className="border border-line-strong bg-white p-3 text-[12px] font-medium">
          ფასები ვერ წაიკითხა: {priceError} — ქვემოთ ფასის სვეტები არ არის სანდო.
        </p>
      )}

      <form
        onSubmit={(e) => { e.preventDefault(); go({ query: query.trim() }); }}
        className="flex flex-wrap items-end gap-2"
      >
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">ძებნა</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="SKU · დასახელება · შტრიხკოდი"
            className="h-9 w-72 border border-line-strong px-2 text-[13px] outline-none focus:border-black"
          />
        </label>
        <button type="submit" className="eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px]">
          ძებნა
        </button>
        {filter.query && (
          <button
            type="button"
            onClick={() => { setQuery(""); go({ query: "" }); }}
            className="text-[12px] font-light underline underline-offset-4"
          >
            გასუფთავება
          </button>
        )}
        <span className="ml-auto text-[12px] font-light text-black/60">
          ნაპოვნია <strong className="font-semibold text-black">{total}</strong>
          {total > 0 && ` · ნაჩვენებია ${from}–${to}`}
        </span>
      </form>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(GROUP_LABEL) as PriceFilter["group"][]).map((g) => (
          <button
            key={g}
            onClick={() => go({ group: g })}
            className={`border px-3 py-1 text-[12px] ${
              filter.group === g ? "border-black bg-black text-white" : "border-line-strong bg-white"
            }`}
          >
            {GROUP_LABEL[g]}
          </button>
        ))}
      </div>

      {error && <p className="text-[12px] text-sale">{error}</p>}
      {done && <p className="text-[12px] text-black/70">შენახულია — {done}</p>}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-y border-line text-left">
              <th className="py-2 pr-3 font-medium">პროდუქტი</th>
              <th className="py-2 pr-3 font-medium whitespace-nowrap">საწყისი ფასი</th>
              <th className="py-2 pr-3 font-medium whitespace-nowrap">ფასდაკლებული</th>
              <th className="py-2 pr-3 font-medium whitespace-nowrap">ფასდაკლება</th>
              {canEdit && <th className="py-2 font-medium" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const pct = discountPercent(row.price, row.oldPrice);
              const isEditing = editing === row.sku;
              return (
                <tr key={row.sku} className="border-b border-line align-top">
                  <td className="py-2 pr-3">
                    <span className="font-medium">{row.name}</span>
                    <span className="block text-[11px] font-light text-black/55">
                      SKU {row.sku}
                      {row.barcode && ` · ${row.barcode}`}
                      {!row.isVisible && " · დამალული"}
                      {!row.isActive && " · არააქტიური"}
                    </span>
                  </td>

                  {isEditing ? (
                    <>
                      <td className="py-2 pr-3">
                        <input
                          inputMode="decimal"
                          value={oldPrice}
                          onChange={(e) => { setOldPrice(e.target.value); setConfirming(false); }}
                          placeholder="—"
                          className="h-8 w-24 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          inputMode="decimal"
                          value={price}
                          onChange={(e) => { setPrice(e.target.value); setConfirming(false); }}
                          className="h-8 w-24 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                        />
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <Preview price={price} oldPrice={oldPrice} />
                      </td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1">
                          <button
                            onClick={() => void save(row)}
                            disabled={busy}
                            className="eh-btn eh-btn--filled !h-8 !px-3 !text-[11px]"
                          >
                            {confirming ? "დადასტურება" : "შენახვა"}
                          </button>
                          <button
                            onClick={() => { setEditing(null); setConfirming(false); setError(null); }}
                            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
                          >
                            გაუქმება
                          </button>
                        </div>
                        {confirming && (
                          <p className="mt-1 text-[11px] leading-4">
                            გამოქვეყნდება მაშინვე საიტზე.
                          </p>
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="py-2 pr-3 whitespace-nowrap text-black/70">
                        {money(row.oldPrice)}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap font-semibold">
                        {row.price === null
                          ? <span className="font-light text-black/55">ფასის გარეშე</span>
                          : money(row.price)}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {/* „0%" is never shown: a product with no promotion is
                            not discounted by zero, it is not discounted. */}
                        {pct === null ? <span className="text-black/55">—</span> : `-${pct}%`}
                      </td>
                      {canEdit && (
                        <td className="py-2">
                          <button
                            onClick={() => open(row)}
                            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
                          >
                            შეცვლა
                          </button>
                        </td>
                      )}
                    </>
                  )}
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={canEdit ? 5 : 4} className="py-4 text-[12px] font-light text-black/55">
                  {filter.query
                    ? `„${filter.query}“ — არაფერი მოიძებნა.`
                    : "ამ ფილტრით პროდუქტი არ არის."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <button
            onClick={() => router.push(`/admin/pricing${priceFilterParams(filter, { page: filter.page - 1 })}#prices`)}
            disabled={filter.page <= 1}
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px] disabled:opacity-40"
          >
            წინა
          </button>
          <span className="font-light text-black/60">
            გვერდი {filter.page} / {pages}
          </span>
          <button
            onClick={() => router.push(`/admin/pricing${priceFilterParams(filter, { page: filter.page + 1 })}#prices`)}
            disabled={filter.page >= pages}
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px] disabled:opacity-40"
          >
            შემდეგი
          </button>
        </div>
      )}
    </section>
  );
}

/** The percentage the typed figures would produce, before anything is saved. */
function Preview({ price, oldPrice }: { price: string; oldPrice: string }) {
  const checked = validatePriceEdit(price, oldPrice);
  if (!checked.ok) return <span className="text-sale">{checked.error}</span>;
  const pct = discountPercent(checked.value.price, checked.value.oldPrice);
  return (
    <span>
      {pct === null ? "—" : `-${pct}%`}
      {checked.note && <span className="block text-[11px] font-light text-black/60">{checked.note}</span>}
    </span>
  );
}
