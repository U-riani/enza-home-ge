"use client";

import { useEffect, useState } from "react";
import { AdminButton, AdminCard, AdminInput, AdminSearch, AdminSelect, AdminStatus, AdminAlert, AdminEmpty, AdminIcon } from "./ui/primitives";
import { AdminDialog } from "./ui/interactive";
import {
  categoryDeleteEffect, categoryHolds, categoryTreeOrder, type CategoryRow,
} from "@/lib/category-shape";

/**
 * Create, rename, hide and remove categories (owner's request, 2026-11-12).
 *
 * THE SCREEN SAYS WHAT EACH ACTION COSTS, because these are the only edits in
 * the panel that change the shop's navigation for every visitor at once:
 *
 *   · the ADDRESS (`/products/soft`) is shown beside the name and cannot be
 *     edited. It is in the sitemap and in whatever customers have bookmarked,
 *     and „rename" to the owner means the Georgian words on the menu, which
 *     is `label_ka` and is free to change;
 *   · HIDE is offered first and delete second, in that order, because hiding
 *     is what is almost always wanted: the category leaves the menu, the
 *     products stay where they are, and it is one click to undo;
 *   · a category with anything inside it CANNOT be deleted — the database
 *     refuses it — so the counts are printed on the row and the button is
 *     disabled before anybody clicks it, with the reason beside it;
 *   · MOVING one (owner's request, 2026-11-14) is the same „where does it go"
 *     selector the create form has, on every row. It is the one action here
 *     that also rewrites PRODUCTS — a category cannot move without them or
 *     they fall off the site — so the row says how many will travel and asks
 *     before it does it. `move_category` (0033) does both in one transaction.
 */
export function CategoryManager({ rows }: { rows: CategoryRow[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  /**
   * The English label, kept apart from the Georgian draft (0036). An empty
   * box here is a real value — „no English", which the menu answers with the
   * Georgian — while an empty Georgian box is a refusal, so the two cannot
   * share one state.
   */
  const [draftEn, setDraftEn] = useState<Record<string, string>>({});
  const [newParent, setNewParent] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  /** the parent chosen on each row, before it is saved */
  const [parent, setParent] = useState<Record<string, string>>({});
  const [movingConfirm, setMovingConfirm] = useState<string | null>(null);

  const send = async (body: Record<string, unknown>, key: string) => {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        ok?: boolean; error?: string; moved?: number;
        done?: { moved: number; unslugged: number; extras: number; wasTopLevel: boolean };
      };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      setNewSlug(""); setNewLabel(""); setConfirming(null);
      setDraft({}); setParent({}); setMovingConfirm(null);
      /**
       * The number of products that travelled survives the reload in the URL.
       *
       * A move can rewrite 600 rows; „it saved" is not enough feedback for
       * that, and the component is about to be replaced by a fresh page so it
       * cannot show the number itself.
       */
      if (typeof data.moved === "number" && data.moved > 0) {
        window.location.href = `/admin/categories?moved=${data.moved}`;
        return;
      }
      /**
       * The same, for a deletion (0040). Numbers only in the URL — the page
       * prints them and never echoes a label back, which is the rule the
       * „moved" banner above already follows.
       */
      if (data.done) {
        const { moved, unslugged, extras } = data.done;
        window.location.href = "/admin/categories?removed=1"
          + `&moved=${moved}&unslugged=${unslugged}&extras=${extras}`;
        return;
      }
      // a full reload rather than router.refresh(): this screen's own data and
      // the site's menu both change, and seeing one update without the other
      // is how a correct save looks like a broken one
      window.location.reload();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(null);
    }
  };

  const tops = rows.filter((r) => r.parent_id === null);
  // one ordering, shared with the server and tested in tests/categories.test.ts
  const ordered = categoryTreeOrder(rows);

  /**
   * Why this row cannot be deleted at all, in the owner's words, or null.
   *
   * 🔴 PRODUCTS NO LONGER STOP A DELETION (0040) — they are rehomed by the
   * same transaction that deletes the row, so „37 პროდუქტია ამ კატეგორიაში"
   * stopped being a refusal and became a sentence in the confirmation. What
   * still refuses is structural: a category with children would orphan them,
   * and „სხვა" is where every deletion puts its products, so deleting it
   * would leave the next one with nowhere to go.
   */
  const blocker = (c: CategoryRow): string | null => {
    if (c.is_system) return "სისტემური კატეგორია";
    if (c.child_count > 0) return `${c.child_count} ქვეკატეგორია`;
    return null;
  };

  const [selected, setSelected] = useState(rows[0]?.id ?? "");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [query,setQuery] = useState("");
  const [creating,setCreating] = useState(false);
  useEffect(()=>{
    const id = new URLSearchParams(window.location.search).get("selected");
    if (id && rows.some(r=>r.id===id)) setSelected(id);
  },[rows]);
  const select = (id:string) => {
    setSelected(id);setConfirming(null);setMovingConfirm(null);setError(null);
    const url=new URL(window.location.href);url.searchParams.set("selected",id);window.history.replaceState(null,"",url);
  };
  const c = rows.find(r=>r.id===selected) ?? rows[0];
  const matches = (r:CategoryRow) => [r.label_ka,r.label_en??"",r.slug].some(v=>v.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selectedStop = c ? blocker(c) : null;
  const picked = c ? parent[c.id] ?? c.parent_id ?? "" : "";
  const value = c ? draft[c.id] ?? c.label_ka : "";
  const valueEn = c ? draftEn[c.id] ?? c.label_en ?? "" : "";
  return <div className="grid gap-4">
    <div className="ad-toolbar"><span className="ad-hint">{rows.length} კატეგორია</span><AdminButton variant="primary" icon="plus" disabled={busy!==null} onClick={()=>{setError(null);setCreating(true);}}>ახალი კატეგორია</AdminButton></div>
    {error && !creating && <AdminAlert tone="danger">{error}</AdminAlert>}
    <div className="ad-category-layout">
      <AdminCard>
        <AdminSearch value={query} onChange={e=>setQuery(e.target.value)} placeholder="კატეგორიის ძიება" label="კატეგორიის ძიება"/>
        <div className="ad-tree mt-4">
          {ordered.filter(r=>r.parent_id===null).map(top=>{
            const children = ordered.filter(r=>r.parent_id===top.id);
            const visibleChildren = query.trim() && !matches(top) ? children.filter(matches) : children;
            if(query.trim() && !matches(top) && !visibleChildren.length) return null;
            const expanded = !!query.trim() || !collapsed.includes(top.id);
            return <div key={top.id}>
              <div className="ad-tree-row">
                <AdminButton variant="ghost" icon={expanded?"down":"right"} iconOnly aria-label={`${top.label_ka}: ${expanded?"დახურვა":"გაშლა"}`} aria-expanded={expanded} disabled={!children.length || !!query.trim()} onClick={()=>setCollapsed(old=>old.includes(top.id)?old.filter(id=>id!==top.id):[...old,top.id])}/>
                <button type="button" className={`ad-tree-item${c?.id===top.id?" ad-tree-selected":""}`} aria-pressed={c?.id===top.id} onClick={()=>select(top.id)}><AdminIcon name="package"/><span>{top.label_ka}</span><span className="ad-hint">{categoryHolds(top)}</span></button>
              </div>
              {expanded && visibleChildren.map(child=><button type="button" key={child.id} className={`ad-tree-item ad-tree-child${c?.id===child.id?" ad-tree-selected":""}`} aria-pressed={c?.id===child.id} onClick={()=>select(child.id)}><span>{child.label_ka}</span><span className="ad-hint">{categoryHolds(child)}</span></button>)}
            </div>;
          })}
          {!ordered.some(matches) && <p className="ad-hint p-3">კატეგორია ვერ მოიძებნა.</p>}
        </div>
      </AdminCard>
      {c ? <AdminCard>
        <div className="ad-toolbar mb-4"><h2 className="ad-card-title !mb-0">{c.label_ka}</h2><AdminStatus tone={c.is_active?"success":"neutral"}>{c.is_active?"ხილული":"დამალული"}</AdminStatus></div>
        <p className="ad-hint break-all">/{c.parent_slug ? c.parent_slug+"/" : ""}{c.slug} · {categoryHolds(c)} პროდუქტი {c.parent_id===null && c.import_count!==c.product_count ? `(იმპორტით ${c.import_count})` : ""}</p>
        <div className="grid gap-4 mt-4">
          <div className="grid gap-2"><AdminInput id="category-ka" label="დასახელება (KA)" value={value} disabled={busy!==null} onChange={e=>setDraft(d=>({...d,[c.id]:e.target.value}))}/><div className="ad-actions"><AdminButton variant="primary" disabled={busy!==null || value.trim()===c.label_ka || value.trim().length<2} onClick={()=>void send({action:"rename",id:c.id,label:value},c.id)}>სახელის შენახვა</AdminButton></div></div>
          <div className="grid gap-2"><AdminInput id="category-en" label="დასახელება (EN)" value={valueEn} hint="ცარიელი = ქართული სახელი ინგლისურ მენიუშიც" disabled={busy!==null} onChange={e=>setDraftEn(d=>({...d,[c.id]:e.target.value}))}/><div className="ad-actions"><AdminButton disabled={busy!==null || valueEn.trim()===(c.label_en??"")} onClick={()=>void send({action:"english",id:c.id,label:valueEn},c.id)}>თარგმანის შენახვა</AdminButton></div></div>
          <div className="border-t border-line pt-4 grid gap-2">
            <AdminSelect id="category-parent" label="მდებარეობა" value={picked} disabled={busy!==null || (c.parent_id===null && c.child_count>0)} onChange={e=>{setParent(p=>({...p,[c.id]:e.target.value}));setMovingConfirm(null);}}>
              <option value="">ზედა დონე (მენიუში)</option>{tops.filter(t=>t.id!==c.id).map(t=><option key={t.id} value={t.id}>{t.label_ka}-ის ქვეშ</option>)}
            </AdminSelect>
            {c.parent_id===null && c.child_count>0 && <p className="ad-hint">ქვეკატეგორიები აქვს — ზედა დონეზე უნდა დარჩეს.</p>}
            <div className="ad-actions"><AdminButton disabled={busy!==null || picked===(c.parent_id??"") || (c.parent_id===null && c.child_count>0)} onClick={()=>setMovingConfirm(c.id)}>გადატანა</AdminButton></div>
          </div>
          <div className="ad-actions border-t border-line pt-4">
            <AdminButton disabled={busy!==null} onClick={()=>void send({action:c.is_active?"hide":"show",id:c.id},c.id)}>{c.is_active?"დამალვა":"გამოჩენა"}</AdminButton>
            <AdminButton variant="danger" icon="trash" disabled={busy!==null || selectedStop!==null} onClick={()=>setConfirming(c.id)}>წაშლა</AdminButton>
          </div>
          {selectedStop && <p className="ad-hint">{c.is_system?"სისტემური კატეგორია არ იშლება — აქ გადმოდის წაშლილი კატეგორიების პროდუქტები.":`წაშლა შეუძლებელია — შიგნით ${selectedStop}. ჯერ წაშალეთ ან გადაიტანეთ ისინი.`}</p>}
        </div>
        <AdminDialog open={confirming===c.id} title="კატეგორიის წაშლა" onDismiss={()=>setConfirming(null)} dismissDisabled={busy!==null} footer={<><AdminButton disabled={busy!==null} onClick={()=>setConfirming(null)}>გაუქმება</AdminButton><AdminButton variant="danger" disabled={busy!==null || selectedStop!==null} onClick={()=>void send({action:"delete",id:c.id},c.id)}>წაშლა</AdminButton></>}>
          <AdminAlert tone="warning">{categoryDeleteEffect(c)}</AdminAlert>{error && <AdminAlert tone="danger">{error}</AdminAlert>}
        </AdminDialog>
        <AdminDialog open={movingConfirm===c.id} title="კატეგორიის გადატანა" onDismiss={()=>setMovingConfirm(null)} dismissDisabled={busy!==null} footer={<><AdminButton disabled={busy!==null} onClick={()=>setMovingConfirm(null)}>გაუქმება</AdminButton><AdminButton variant="primary" disabled={busy!==null} onClick={()=>void send({action:"move",id:c.id,parentId:picked},c.id)}>გადატანა</AdminButton></>}>
          <p>{categoryHolds(c)} პროდუქტი გადაინაცვლებს: {picked?rows.find(r=>r.id===picked)?.label_ka:"ზედა დონე"}. </p><p className="ad-hint mt-2">პროდუქტები ხელით გადატანილად ჩაიწერება — შემდეგი Excel-იმპორტი მათ უკან ვერ დააბრუნებს.</p>{error && <AdminAlert tone="danger">{error}</AdminAlert>}
        </AdminDialog>
      </AdminCard> : <AdminEmpty title="კატეგორია არ არის"/>}
    </div>
    <AdminDialog open={creating} title="ახალი კატეგორია" onDismiss={()=>setCreating(false)} dismissDisabled={busy!==null} footer={<><AdminButton disabled={busy!==null} onClick={()=>setCreating(false)}>გაუქმება</AdminButton><AdminButton variant="primary" disabled={busy!==null || newLabel.trim().length<2 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(newSlug)} onClick={()=>void send({action:"create",parentId:newParent,slug:newSlug,label:newLabel},"new")}>შექმნა</AdminButton></>}>
      <div className="grid gap-4">
        <AdminSelect id="new-category-parent" label="მდებარეობა" value={newParent} onChange={e=>setNewParent(e.target.value)}><option value="">ზედა დონე (მენიუში)</option>{tops.map(t=><option key={t.id} value={t.id}>{t.label_ka}-ის ქვეშ</option>)}</AdminSelect>
        <AdminInput id="new-category-name" label="სახელი" value={newLabel} onChange={e=>setNewLabel(e.target.value)}/>
        <AdminInput id="new-category-slug" label="მისამართი (Slug)" value={newSlug} hint="მისამართი შექმნის შემდეგ არ იცვლება." onChange={e=>setNewSlug(e.target.value.toLowerCase())}/>
        {error && <AdminAlert tone="danger">{error}</AdminAlert>}
      </div>
    </AdminDialog>
  </div>;
}
