"use client";

import { useState } from "react";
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

  return (
    <div className="space-y-6">
      {error && <p className="text-[12px] text-sale">{error}</p>}

      <section className="border border-line">
        <div className="grid grid-cols-[1fr_auto] gap-3 border-b border-line bg-surface px-4 py-2 text-[11px] font-medium">
          <span>კატეგორია</span>
          <span>ქმედება</span>
        </div>

        <ul className="divide-y divide-line">
          {ordered.map((c) => {
            const sub = c.parent_id !== null;
            const stop = blocker(c);
            const value = draft[c.id] ?? c.label_ka;
            const valueEn = draftEn[c.id] ?? c.label_en ?? "";
            return (
              <li key={c.id} className={`px-4 py-3 ${sub ? "bg-surface-2" : ""}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className={sub ? "pl-6 text-[12px]" : "text-[12px] font-medium"}>
                    <input
                      value={value}
                      onChange={(e) => setDraft((d) => ({ ...d, [c.id]: e.target.value }))}
                      className="h-8 w-[200px] border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                    />
                  </span>

                  <span className={sub ? "text-[12px]" : "text-[12px]"}>
                    <input
                      value={valueEn}
                      onChange={(e) => setDraftEn((d) => ({ ...d, [c.id]: e.target.value }))}
                      placeholder="English"
                      aria-label={`${c.label_ka} — English`}
                      className="h-8 w-[170px] border border-line-strong px-2 text-[12px] font-light outline-none placeholder:text-black/55 focus:border-black"
                    />
                  </span>

                  <code className="bg-surface px-1.5 py-0.5 text-[11px] font-light text-black/60">
                    /{sub ? `${c.parent_slug}/` : ""}{c.slug}
                  </code>

                  <span className="text-[11px] font-light text-black/60">
                    {categoryHolds(c)} პროდუქტი
                    {sub === false && c.import_count !== c.product_count && (
                      <span title="იმპორტის მიხედვით — სხვაობა ხელით გადატანილი პროდუქტებია">
                        {" "}(იმპორტით {c.import_count})
                      </span>
                    )}
                  </span>

                  {!c.is_active && (
                    <span className="bg-[#fdf6e6] px-2 py-[2px] text-[10px] font-light text-[#7a5a12]">
                      დამალულია
                    </span>
                  )}

                  <span className="ml-auto flex flex-wrap items-center gap-3">
                    <button
                      onClick={() => void send({ action: "rename", id: c.id, label: value }, c.id)}
                      disabled={busy !== null || value.trim() === c.label_ka || value.trim().length < 2}
                      className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
                    >
                      სახელის შენახვა
                    </button>
                    <button
                      onClick={() => void send(
                        { action: "english", id: c.id, label: valueEn }, c.id,
                      )}
                      disabled={busy !== null || valueEn.trim() === (c.label_en ?? "")}
                      className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
                      title="ინგლისური სახელი /en მენიუსთვის; ცარიელი = ქართული ჩანს"
                    >
                      English
                    </button>
                    <button
                      onClick={() => void send(
                        { action: c.is_active ? "hide" : "show", id: c.id }, c.id,
                      )}
                      disabled={busy !== null}
                      className="text-[11px] font-light underline underline-offset-2 text-black/60"
                    >
                      {c.is_active ? "დამალვა" : "გამოჩენა"}
                    </button>

                    {confirming === c.id ? (
                      <span className="flex flex-wrap items-center gap-2 text-[11px]">
                        {/* what it will do, BEFORE the click — see
                            `categoryDeleteEffect` for why the sentence
                            differs between the two levels */}
                        <span className="text-sale">
                          წავშალო? {categoryDeleteEffect(c)}
                        </span>
                        <button
                          onClick={() => void send({ action: "delete", id: c.id }, c.id)}
                          disabled={busy !== null}
                          className="font-medium text-sale underline underline-offset-2"
                        >
                          დიახ
                        </button>
                        <button
                          onClick={() => setConfirming(null)}
                          className="font-light text-black/60 underline underline-offset-2"
                        >
                          არა
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={() => setConfirming(c.id)}
                        disabled={busy !== null || stop !== null}
                        title={stop ?? undefined}
                        className="text-[11px] font-light underline underline-offset-2 text-black/60 disabled:no-underline disabled:opacity-45"
                      >
                        წაშლა
                      </button>
                    )}
                  </span>
                </div>

                {/* Owner's request, 2026-11-14: where this category sits,
                    changed from the row itself with the same selector the
                    create form uses. */}
                {(() => {
                  const now = c.parent_id ?? "";
                  const picked = parent[c.id] ?? now;
                  const locked = c.parent_id === null && c.child_count > 0;
                  const travellers = categoryHolds(c);
                  const target = picked
                    ? `„${rows.find((r) => r.id === picked)?.label_ka ?? "?"}"-ის ქვეშ`
                    : "ზედა დონეზე";
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-2 pl-6 text-[11px]">
                      <span className="font-medium text-black/70">სად მდებარეობს:</span>
                      <select
                        value={picked}
                        onChange={(e) => {
                          setParent((m) => ({ ...m, [c.id]: e.target.value }));
                          setMovingConfirm(null);
                        }}
                        disabled={busy !== null || locked}
                        className="h-8 min-w-[190px] border border-line-strong bg-white px-2 text-[11px] outline-none focus:border-black disabled:bg-surface disabled:text-black/55"
                      >
                        <option value="">ზედა დონე (მენიუში)</option>
                        {tops
                          .filter((t) => t.id !== c.id)
                          .map((t) => (
                            <option key={t.id} value={t.id}>{t.label_ka}-ის ქვეშ</option>
                          ))}
                      </select>

                      {locked ? (
                        <span className="font-light text-black/55">
                          ქვეკატეგორიები აქვს — ზედა დონეზე უნდა დარჩეს
                        </span>
                      ) : movingConfirm === c.id ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-black/75">
                            {travellers > 0
                              ? `${travellers} პროდუქტი ${target} გადაინაცვლებს. გადავიტანო?`
                              : `გადავიტანო ${target}?`}
                          </span>
                          <button
                            onClick={() => void send(
                              { action: "move", id: c.id, parentId: picked }, c.id,
                            )}
                            disabled={busy !== null}
                            className="font-medium underline underline-offset-2"
                          >
                            დიახ
                          </button>
                          <button
                            onClick={() => setMovingConfirm(null)}
                            className="font-light text-black/60 underline underline-offset-2"
                          >
                            არა
                          </button>
                        </span>
                      ) : (
                        <button
                          onClick={() => setMovingConfirm(c.id)}
                          disabled={busy !== null || picked === now}
                          className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px] disabled:opacity-45"
                        >
                          გადატანა
                        </button>
                      )}

                      {/* said before the save, not after: these products stop
                          following the spreadsheet for good */}
                      {movingConfirm === c.id && travellers > 0 && (
                        <span className="w-full font-light text-black/55">
                          პროდუქტები ხელით გადატანილად ჩაიწერება — მომდევნო Excel-იმპორტი
                          მათ უკან ვერ დააბრუნებს.
                        </span>
                      )}
                    </div>
                  );
                })()}

                {stop && (
                  <p className="mt-1 text-[11px] font-light text-black/55">
                    {c.is_system
                      ? "ეს კატეგორია არ იშლება — სწორედ აქ გადმოდის წაშლილი კატეგორიების პროდუქტები. დამალვა და სახელის შეცვლა მუშაობს."
                      : `წაშლა შეუძლებელია — შიგნით ${stop}. ჯერ წაშალეთ ან გადაიტანეთ ისინი. დამალვა მუშაობს ყოველთვის.`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="border border-line p-4">
        <p className="text-[13px] font-semibold">ახალი კატეგორია</p>
        <p className="mt-1 text-[11px] font-light leading-4 text-black/55">
          მისამართი მხოლოდ შექმნისას ირჩევა და შემდეგ აღარ იცვლება — ის არის
          გვერდის ბმული (მაგ. <code>/products/new-sofas</code>), რომელიც
          საიტმეპშიც ხვდება და მომხმარებელთანაც რჩება. სახელი ნებისმიერ დროს
          იცვლება.
        </p>

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">სად</span>
            <select
              value={newParent}
              onChange={(e) => setNewParent(e.target.value)}
              className="h-8 min-w-[200px] border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black"
            >
              <option value="">ზედა დონე (მენიუში)</option>
              {tops.map((c) => (
                <option key={c.id} value={c.id}>{c.label_ka}-ის ქვეშ</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">სახელი</span>
            <input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="მაგ. ბაღის ავეჯი"
              className="h-8 w-[200px] border border-line-strong px-2 text-[12px] outline-none focus:border-black"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">მისამართი</span>
            <input
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value.toLowerCase())}
              placeholder="garden"
              className="h-8 w-[160px] border border-line-strong px-2 text-[12px] outline-none focus:border-black"
            />
          </label>
          <button
            onClick={() => void send(
              { action: "create", parentId: newParent, slug: newSlug, label: newLabel },
              "new",
            )}
            disabled={
              busy !== null
              || newLabel.trim().length < 2
              || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(newSlug)
            }
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
          >
            შექმნა
          </button>
        </div>
      </section>
    </div>
  );
}
