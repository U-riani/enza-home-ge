"use client";

import { useEffect, useState } from "react";
import { AdminDialog } from "./ui/interactive";
import { AdminButton, AdminSearch, AdminTable, AdminStatus, AdminInput, AdminAlert, AdminPagination } from "./ui/primitives";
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
  useEffect(()=>setQuery(filter.query),[filter.query]);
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
    if (!canEdit || busy || priceError) return;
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

  const selected=rows.find(r=>r.sku===editing);
  const close=()=>{if(busy)return;setEditing(null);setConfirming(false);setError(null);};
  return <section id="prices" className="grid gap-4">
    <p className="ad-hint">ფასის შეცვლა მაშინვე ქვეყნდება; დანარჩენი პროდუქტების ფასები უცვლელი რჩება.</p>
    {priceError&&<AdminAlert tone="danger">ფასები ვერ წაიკითხა: {priceError} — ფასის სვეტები არ არის სანდო.</AdminAlert>}
    {done&&<AdminAlert tone="success">შენახულია — {done}</AdminAlert>}
    <form className="ad-toolbar" onSubmit={e=>{e.preventDefault();go({query:query.trim()});}}>
      <AdminSearch value={query} onChange={e=>setQuery(e.target.value)} placeholder="SKU · დასახელება · შტრიხკოდი" label="ფასების ძიება"/>
      <AdminButton type="submit" variant="primary" icon="search">ძიება</AdminButton>
      {filter.query&&<AdminButton onClick={()=>{setQuery("");go({query:""});}}>გასუფთავება</AdminButton>}
    </form>
    <div className="ad-actions">{(Object.keys(GROUP_LABEL) as PriceFilter["group"][]).map(g=><AdminButton key={g} variant={filter.group===g?"primary":"secondary"} aria-pressed={filter.group===g} onClick={()=>go({group:g})}>{GROUP_LABEL[g]}</AdminButton>)}</div>
    <AdminTable label="პროდუქტების ფასები" className="min-w-[680px]">
      <thead><tr><th>პროდუქტი</th><th className="text-right">საწყისი ფასი</th><th className="text-right">გასაყიდი ფასი</th><th className="text-right">ფასდაკლება</th>{canEdit&&<th>ქმედება</th>}</tr></thead>
      <tbody>{rows.map(row=>{
        const pct=discountPercent(row.price,row.oldPrice);
        return <tr key={row.sku}>
          <td><strong>{row.name}</strong><div className="ad-hint">SKU {row.sku}{row.barcode&&` · ${row.barcode}`}{!row.isVisible&&" · დამალული"}{!row.isActive&&" · არააქტიური"}</div></td>
          <td className="text-right tabular-nums">{money(row.oldPrice)}</td>
          <td className="text-right font-semibold tabular-nums">{row.price===null?"—":money(row.price)}</td>
          <td className="text-right">{pct===null?"—":<AdminStatus tone="success">-{pct}%</AdminStatus>}</td>
          {canEdit&&<td><AdminButton icon="edit" iconOnly aria-label={`ფასის შეცვლა: ${row.sku}`} disabled={Boolean(priceError)||busy} onClick={()=>open(row)}/></td>}
        </tr>;
      })}{rows.length===0&&<tr><td colSpan={canEdit?5:4}>პროდუქტი ვერ მოიძებნა.</td></tr>}</tbody>
    </AdminTable>
    <AdminPagination page={filter.page} pages={pages} summary={`${from}–${to} / ${total}`} previousHref={filter.page>1?`/admin/pricing${priceFilterParams(filter,{page:filter.page-1})}#prices`:undefined} nextHref={filter.page<pages?`/admin/pricing${priceFilterParams(filter,{page:filter.page+1})}#prices`:undefined}/>
    {selected&&canEdit&&<AdminDialog open={true} title="ფასის რედაქტირება" onDismiss={close} dismissDisabled={busy} footer={<><AdminButton disabled={busy} onClick={close}>გაუქმება</AdminButton><AdminButton variant="primary" disabled={busy||Boolean(priceError)} onClick={()=>void save(selected)}>{busy?"ინახება…":confirming?"დადასტურება და გამოქვეყნება":"შენახვა"}</AdminButton></>}>
      <div className="grid gap-4"><div><strong>{selected.name}</strong><p className="ad-hint">SKU: {selected.sku}</p></div>
        <AdminInput id="price-old" label="საწყისი ფასი (₾)" inputMode="decimal" value={oldPrice} disabled={busy} hint="ცარიელი — ფასდაკლების გარეშე" onChange={e=>{setOldPrice(e.target.value);setConfirming(false);setError(null);}}/>
        <AdminInput id="price-current" label="გასაყიდი ფასი (₾)" inputMode="decimal" value={price} disabled={busy} onChange={e=>{setPrice(e.target.value);setConfirming(false);setError(null);}}/>
        <div className="ad-card">ფასდაკლება: <Preview price={price} oldPrice={oldPrice}/></div>
        {confirming&&<AdminAlert tone="warning">დადასტურების შემდეგ ახალი ფასი მაშინვე გამოქვეყნდება საიტზე.</AdminAlert>}
        {error&&<AdminAlert tone="danger">{error}</AdminAlert>}
      </div>
    </AdminDialog>}
  </section>;
}
function Preview({ price,oldPrice }:{price:string;oldPrice:string}){
  const checked=validatePriceEdit(price,oldPrice);
  if(!checked.ok)return <span className="ad-field-error">{checked.error}</span>;
  const pct=discountPercent(checked.value.price,checked.value.oldPrice);
  return <><strong>{pct===null?"—":`-${pct}%`}</strong>{checked.value.oldPrice!==null&&<p className="ad-hint">სხვაობა: {formatMoney(checked.value.oldPrice-checked.value.price)}</p>}{checked.note&&<p className="ad-hint">{checked.note}</p>}</>;
}
