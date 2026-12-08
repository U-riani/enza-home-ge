"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { OVERRIDABLE_FIELDS, type OverridableField } from "@/lib/overrides";

/** What each field is called on screen. The key is the database's. */
const FIELD_LABEL: Record<OverridableField, string> = {
  name_ka: "სახელი",
  subtitle_ka: "ქვესათაური",
  description_ka: "აღწერა",
  brand: "ბრენდი",
  material: "მასალა",
  colour_ka: "ფერი (ტექსტი)",
  size: "ზომა",
  badge_ka: "ნიშანი",
  seo_title: "SEO სათაური",
  seo_description: "SEO აღწერა",
};

export type FieldState = {
  field: OverridableField;
  base: string | null;
  override: string | null;
  /** set when the imports moved the base after the correction was made */
  drift: { was: string | null; now: string | null } | null;
};

/**
 * One product, in two columns: what the imports wrote, and what a person
 * decided instead (owner's item 2).
 *
 * The left column is never editable. It is the ERP's and the spreadsheet's
 * answer, and seeing it beside the correction is the whole point — an editor
 * that showed only the final value would make it impossible to tell a
 * deliberate correction from a stale import.
 */
export function ProductEditor({ sku, fields }: { sku: string; fields: FieldState[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Record<OverridableField, string>>>({});

  const send = async (body: Record<string, unknown>, mark: string) => {
    setBusy(mark);
    setError(null);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(sku)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      setDraft({});
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      {error && <p className="mb-3 text-[12px] text-sale">{error}</p>}

      <div className="grid grid-cols-[150px_1fr_1fr] gap-px bg-line text-[12px]">
        <div className="bg-surface px-3 py-2 font-medium">ველი</div>
        <div className="bg-surface px-3 py-2 font-medium">ERP / იმპორტის მნიშვნელობა</div>
        <div className="bg-surface px-3 py-2 font-medium">ხელით შეცვლილი</div>

        {OVERRIDABLE_FIELDS.map((field) => {
          const state = fields.find((f) => f.field === field)!;
          const value = draft[field] ?? state.override ?? "";
          const changed = value.trim() !== (state.override ?? "");
          return (
            <FieldRow
              key={field}
              label={FIELD_LABEL[field]}
              state={state}
              value={value}
              changed={changed}
              busy={busy === field}
              disabled={busy !== null}
              onChange={(v) => setDraft((d) => ({ ...d, [field]: v }))}
              onSave={() => void send({ action: "override", field, value }, field)}
              onRestore={() => void send({ action: "restore", field }, field)}
            />
          );
        })}
      </div>
    </div>
  );
}

function FieldRow({
  label, state, value, changed, busy, disabled, onChange, onSave, onRestore,
}: {
  label: string;
  state: FieldState;
  value: string;
  changed: boolean;
  busy: boolean;
  disabled: boolean;
  onChange: (v: string) => void;
  onSave: () => void;
  onRestore: () => void;
}) {
  return (
    <>
      <div className="bg-white px-3 py-3 font-medium">{label}</div>

      <div className="bg-white px-3 py-3 font-light leading-5 text-black/70">
        {state.base ?? <span className="text-black/55">—</span>}
        {/* the owner asked not to have a black box: when the imports move a
            value underneath a correction, the screen says so and the
            correction keeps winning until they decide otherwise */}
        {state.drift && (
          <p className="mt-2 border border-[#e8c98a] bg-[#fdf6e6] p-2 text-[11px] leading-4 text-[#7a5a12]">
            ⚠︎ იმპორტში შეიცვალა: „{state.drift.was ?? "—"}" → „{state.drift.now ?? "—"}".
            თქვენი ვერსია ისევ ძალაშია.
          </p>
        )}
      </div>

      <div className="bg-white px-3 py-3">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={value.length > 60 ? 3 : 1}
          placeholder="—"
          className="w-full border border-line-strong px-2 py-1 text-[12px] outline-none focus:border-black"
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            onClick={onSave}
            disabled={disabled || !changed || !value.trim()}
            className="eh-btn eh-btn--outlined !h-7 !px-3 !text-[11px]"
          >
            შენახვა
          </button>
          {state.override && (
            <button
              onClick={onRestore}
              disabled={disabled}
              className="text-[11px] font-light underline underline-offset-2 text-black/60"
            >
              იმპორტის მნიშვნელობის დაბრუნება
            </button>
          )}
          {busy && <span className="text-[11px] font-light text-black/55">ინახება…</span>}
        </div>
      </div>
    </>
  );
}
