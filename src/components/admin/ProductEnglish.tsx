"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ENGLISH_FIELDS, ENGLISH_LABEL, ENGLISH_MAX, englishProgress, type EnglishField,
} from "@/lib/english";

export type EnglishState = {
  field: EnglishField;
  /** what the shop shows in Georgian today — the text being translated */
  georgian: string | null;
  /** what it shows on /en; null means „nothing yet", and /en shows the Georgian */
  english: string | null;
};

/**
 * The English text of one product (phase 3 of the owner's GEO/ENG request,
 * 2026-11-20).
 *
 * 🔴 THE PANEL ITSELF STAYS GEORGIAN — that was the owner's instruction, and
 * it is not contradicted by this screen. What the panel needed was not
 * translating; it was a PLACE TO TYPE English into. Migration 0036 gave the
 * database twelve `_en` columns and the storefront reads them, and until this
 * screen existed every one of them could only ever be NULL: the English shop
 * was structurally complete and permanently empty.
 *
 * Both languages are shown side by side on purpose. A translation box with no
 * source beside it is a box somebody fills in from memory.
 *
 * Only fields that HAVE Georgian text are offered. 2,604 of 3,204 products
 * carry no subtitle and 1,490 no description, and an empty box labelled
 * „subtitle" invites somebody to invent one in English that does not exist in
 * Georgian — two shops with different content, which is the thing hreflang
 * promises a crawler does not happen.
 */
export function ProductEnglish({
  sku, slug, fields,
}: {
  sku: string;
  slug: string;
  fields: EnglishState[];
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Record<string, string>>(
    Object.fromEntries(fields.map((f) => [f.field, f.english ?? ""])),
  );
  const [busy, setBusy] = useState<EnglishField | null>(null);
  const [saved, setSaved] = useState<EnglishField | null>(null);
  const [error, setError] = useState<string | null>(null);

  const translatable = fields.filter((f) => (f.georgian ?? "").trim());
  const progress = englishProgress(
    Object.fromEntries(fields.map((f) => [f.field, f.georgian])),
    Object.fromEntries(fields.map((f) => [f.field, f.english])),
  );

  const save = async (field: EnglishField) => {
    setBusy(field);
    setError(null);
    setSaved(null);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(sku)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "english", field, value: draft[field] ?? "" }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "ვერ შეინახა.");
        return;
      }
      setSaved(field);
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="border border-line p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[13px] font-semibold">
          ინგლისური ტექსტი
          <span className="ml-2 font-light text-black/60">
            {progress.translated} / {progress.translatable} ველი
          </span>
        </p>
        <Link
          href={`/en/p/${slug}`}
          target="_blank"
          className="text-[11px] font-light underline underline-offset-2 text-black/60"
        >
          /en გვერდის ნახვა →
        </Link>
      </div>

      <p className="mt-1 text-[11px] font-light text-black/60">
        ცარიელი ველი ნიშნავს „ინგლისური არ არის" — მაშინ ინგლისურ გვერდზე ქართული ჩანს.
        ეს ველები Excel-ის ატვირთვა არ შლის.
      </p>

      {translatable.length === 0 ? (
        <p className="mt-3 text-[12px] font-light text-black/60">
          ამ პროდუქტს ქართული ტექსტი არ აქვს — სათარგმნი არაფერია.
        </p>
      ) : (
        <div className="mt-4 space-y-5">
          {translatable.map((f) => {
            const long = f.field === "description_en";
            const value = draft[f.field] ?? "";
            const changed = value.trim() !== (f.english ?? "").trim();
            return (
              <div key={f.field} className="grid gap-2 lg:grid-cols-2">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-black/55">
                    {ENGLISH_LABEL[f.field]} · ქართული
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-[13px] font-light text-black/75">
                    {f.georgian}
                  </p>
                </div>
                <div>
                  <label
                    htmlFor={`en-${f.field}`}
                    className="text-[11px] font-medium uppercase tracking-[0.06em] text-black/55"
                  >
                    {ENGLISH_LABEL[f.field]} · English
                  </label>
                  {long ? (
                    <textarea
                      id={`en-${f.field}`}
                      rows={5}
                      maxLength={ENGLISH_MAX[f.field]}
                      value={value}
                      onChange={(e) => setDraft({ ...draft, [f.field]: e.target.value })}
                      className="mt-1 w-full border border-line px-3 py-2 text-[13px] font-light outline-none focus:border-black"
                    />
                  ) : (
                    <input
                      id={`en-${f.field}`}
                      maxLength={ENGLISH_MAX[f.field]}
                      value={value}
                      onChange={(e) => setDraft({ ...draft, [f.field]: e.target.value })}
                      className="mt-1 h-10 w-full border border-line px-3 text-[13px] font-light outline-none focus:border-black"
                    />
                  )}
                  <div className="mt-2 flex items-center gap-3">
                    <button
                      type="button"
                      disabled={busy !== null || !changed}
                      onClick={() => save(f.field)}
                      className="h-9 border border-black px-4 text-[12px] font-semibold uppercase tracking-[0.04em] transition-colors hover:bg-black hover:text-white disabled:border-line disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-black"
                    >
                      {busy === f.field ? "ინახება…" : "შენახვა"}
                    </button>
                    {!f.english && !changed && (
                      <span className="text-[11px] font-light text-black/55">
                        ჯერ არ არის ნათარგმნი
                      </span>
                    )}
                    {saved === f.field && !changed && (
                      <span className="text-[11px] font-light text-[#1f6b45]">შენახულია</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="mt-3 text-[12px] font-light text-[#97231f]">{error}</p>}
    </section>
  );
}
