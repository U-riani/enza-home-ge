"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminButton, AdminCard, AdminSearch, AdminSelect } from "./ui/primitives";
import { finderIsEmpty, parseFinderFilter, type FinderFacets } from "@/lib/product-finder";

/**
 * The filter panel above the product list (owner's request, 2026-11-13, 4.1–4.5).
 *
 * Built the way `OrdersToolbar` is, and for the same reason: THE FILTER LIVES
 * IN THE URL, not in component state. „open this and you'll see what I'm
 * looking at" is most of what a finder is for, and it also means the server
 * does the filtering over the whole catalogue — the browser never receives
 * 4,355 products in order to show sixty.
 *
 * The options themselves are counted on the server from the catalogue, so
 * nothing here is a hard-coded list of sizes or colours that could drift from
 * what the shop actually sells.
 */
export function ProductFilters({
  facets,
  total,
  shown,
}: {
  facets: FinderFacets;
  total: number;
  shown: number;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const filter = parseFinderFilter(new URLSearchParams(params.toString()));
  const [q, setQ] = useState(filter.q);
  useEffect(() => setQ(filter.q), [filter.q]);

  /**
   * One navigation per change. `page` is always dropped: staying on page 4 of
   * a filter that now has two results shows an empty screen and reads as
   * „nothing matches".
   */
  const go = (edit: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(params.toString());
    edit(p);
    p.delete("page");
    router.push(`/admin/products${p.toString() ? `?${p}` : ""}`);
  };

  const set = (key: string, value: string) =>
    go((p) => { if (value) p.set(key, value); else p.delete(key); });

  /** Ticking and unticking one value of a repeated parameter. */
  const toggle = (key: string, value: string) =>
    go((p) => {
      const on = p.getAll(key);
      p.delete(key);
      for (const v of on.includes(value) ? on.filter((x) => x !== value) : [...on, value]) {
        p.append(key, v);
      }
    });

  const [advanced, setAdvanced] = useState(filter.sizes.length > 0 || filter.colours.length > 0);
  const chip = (active: boolean) => "ad-chip" + (active ? " ad-chip-active" : "");
  return (
    <AdminCard>
      <form onSubmit={e => { e.preventDefault(); set("q",q); }} className="ad-toolbar">
        <AdminSearch value={q} onChange={e => setQ(e.target.value)} placeholder="სახელი · აღწერა · შტრიხკოდი · არტიკული · დაჯგუფება" label="პროდუქტის ძიება"/>
        <AdminButton type="submit" variant="primary" icon="search">ძიება</AdminButton>
        <AdminButton icon="filter" aria-expanded={advanced} onClick={() => setAdvanced(v=>!v)}>დამატებითი ფილტრები{filter.sizes.length+filter.colours.length > 0 ? ` (${filter.sizes.length+filter.colours.length})` : ""}</AdminButton>
        {!finderIsEmpty(filter) && <AdminButton variant="ghost" onClick={() => {setQ("");router.push("/admin/products");}}>გასუფთავება</AdminButton>}
      </form>
      <div className="ad-filter-grid mt-4">
        <AdminSelect id="finder-cat" label="კატეგორია" value={filter.category} onChange={e=>go(p=>{p.delete("sub");if(e.target.value)p.set("cat",e.target.value);else p.delete("cat");})}>
          <option value="">ყველა კატეგორია</option>{filter.category && !facets.categories.some(c=>c.value===filter.category) && <option value={filter.category}>{filter.category} (0)</option>}{facets.categories.map(c=><option key={c.value} value={c.value}>{c.label} ({c.count})</option>)}
        </AdminSelect>
        <AdminSelect id="finder-sub" label="ქვეკატეგორია" value={filter.sub} disabled={!facets.subs.length && !filter.sub} onChange={e=>set("sub",e.target.value)}>
          <option value="">ყველა ქვეკატეგორია</option>{filter.sub && !facets.subs.some(c=>c.value===filter.sub) && <option value={filter.sub}>{filter.sub} (0)</option>}{facets.subs.map(c=><option key={c.value} value={c.value}>{c.label} ({c.count})</option>)}
        </AdminSelect>
        <AdminSelect id="finder-visibility" label="ხილვადობა" value={filter.visibility ?? ""} onChange={e=>set("visibility",e.target.value)}>
          <option value="">ყველა</option><option value="visible">ხილული</option><option value="hidden">დამალული / არააქტიური</option>
        </AdminSelect>
        <AdminSelect id="finder-correction" label="შესწორება" value={filter.correction ?? ""} onChange={e=>set("correction",e.target.value)}>
          <option value="">ყველა</option><option value="corrected">ტექსტურად შესწორებული</option><option value="original">შესწორების გარეშე</option>
        </AdminSelect>
        <AdminSelect id="finder-sort" label="დალაგება" value={filter.sort ?? ""} onChange={e=>set("sort",e.target.value)}>
          <option value="">ნაგულისხმევი</option>
          <option value="created-desc">დამატების თარიღი — უახლესი</option>
          <option value="created-asc">დამატების თარიღი — უძველესი</option>
          <option value="updated-desc">განახლების თარიღი — უახლესი</option>
          <option value="updated-asc">განახლების თარიღი — უძველესი</option>
        </AdminSelect>
      </div>
      {advanced && <div className="mt-4 grid gap-4 border-t border-line pt-4">
        <div><div className="ad-toolbar"><strong className="text-[13px]">ზომები</strong>{filter.sizes.length>0 && <AdminButton variant="ghost" onClick={()=>go(p=>p.delete("size"))}>მოხსნა ({filter.sizes.length})</AdminButton>}</div>
          <div className="ad-chips">{facets.sizes.map(s=><button type="button" key={s.value} className={chip(filter.sizes.includes(s.value))} aria-pressed={filter.sizes.includes(s.value)} onClick={()=>toggle("size",s.value)}>{s.label} ({s.count})</button>)}{filter.sizes.filter(s=>!facets.sizes.some(f=>f.value===s)).map(s=><button type="button" key={s} className={chip(true)} aria-pressed onClick={()=>toggle("size",s)}>{s} (0)</button>)}</div>
        </div>
        <div><div className="ad-toolbar"><strong className="text-[13px]">ფერები</strong>{filter.colours.length>0 && <AdminButton variant="ghost" onClick={()=>go(p=>p.delete("colour"))}>მოხსნა ({filter.colours.length})</AdminButton>}</div>
          <div className="ad-chips">{facets.colours.map(c=><button type="button" key={c.value} className={chip(filter.colours.includes(c.value))} aria-pressed={filter.colours.includes(c.value)} onClick={()=>toggle("colour",c.value)}><span className="ad-swatch" style={{background:c.hex}} aria-hidden/>{c.label} ({c.count})</button>)}{filter.colours.filter(c=>!facets.colours.some(f=>f.value===c)).map(c=><button type="button" key={c} className={chip(true)} aria-pressed onClick={()=>toggle("colour",c)}>{c} (0)</button>)}</div>
        </div>
      </div>}
      <p className="ad-hint mt-4">ნაპოვნია {total.toLocaleString("ka-GE")} · ნაჩვენებია {shown}</p>
    </AdminCard>
  );
}
