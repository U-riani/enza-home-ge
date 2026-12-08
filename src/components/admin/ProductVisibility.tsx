"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  VISIBILITY_EFFECT, VISIBILITY_LABEL, visibilityBlock, visibilityState,
} from "@/lib/visibility";

/**
 * „Show this product on the site / hide it" (owner's request, 2026-11-19).
 *
 * The nearest thing this panel has to deleting a product, and deliberately
 * not a delete: nothing is removed, the photographs, corrections and order
 * history stay, and the same switch puts it back. There is no hard delete
 * anywhere in this system and this does not introduce one.
 *
 * THE CONFIRMATION IS ONLY ON THE WAY OUT. Hiding is the direction a customer
 * notices — a product gone from the catalogue, its page answering 404 — so it
 * asks first and says what will happen. Showing a product again needs no
 * ceremony; the worst case is that it is visible, which is where it started.
 */
export function ProductVisibility({
  sku,
  isVisible,
  isActive,
}: {
  sku: string;
  isVisible: boolean;
  isActive: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const state = visibilityState(isVisible, isActive);
  const blocked = visibilityBlock(state);

  const save = async (visible: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(sku)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "visibility", visible }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "ვერ შეინახა.");
        return;
      }
      setConfirming(false);
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(false);
    }
  };

  const dot = state === "live" ? "bg-[#1a7f37]" : "bg-black/35";

  return (
    <section className="rounded border border-line bg-white p-4">
      <h2 className="text-[13px] font-semibold">საიტზე გამოჩენა</h2>

      <p className="mt-2 flex items-center gap-2 text-[13px]">
        <span className={`inline-block h-2 w-2 rounded-full ${dot}`} aria-hidden />
        <span className={state === "live" ? "font-medium" : "text-black/70"}>
          {VISIBILITY_LABEL[state]}
        </span>
      </p>

      {blocked ? (
        <p className="mt-2 text-[12px] font-light text-black/70">{blocked}</p>
      ) : state === "live" ? (
        confirming ? (
          <div className="mt-3 rounded border border-[#e8c98a] bg-[#fdf6e6] p-3">
            <p className="text-[12px] text-[#7a5a12]">{VISIBILITY_EFFECT.hide}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => void save(false)}
                disabled={busy}
                className="eh-btn eh-btn--filled !h-8 !px-3 !text-[11px]"
              >
                {busy ? "ინახება…" : "დიახ, დამალე"}
              </button>
              <button
                onClick={() => setConfirming(false)}
                disabled={busy}
                className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
              >
                გაუქმება
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setConfirming(true)}
            className="eh-btn eh-btn--outlined mt-3 !h-8 !px-3 !text-[11px]"
          >
            საიტზე დამალვა
          </button>
        )
      ) : (
        <div className="mt-3">
          <button
            onClick={() => void save(true)}
            disabled={busy}
            className="eh-btn eh-btn--filled !h-8 !px-3 !text-[11px]"
          >
            {busy ? "ინახება…" : "საიტზე გამოჩენა"}
          </button>
          <p className="mt-2 text-[12px] font-light text-black/70">
            {VISIBILITY_EFFECT.show}
          </p>
        </div>
      )}

      {error && <p className="mt-3 text-[12px] text-sale">{error}</p>}

      <p className="mt-3 text-[11px] font-light text-black/60">
        პროდუქტი არსად არ იშლება — ფოტოები, შესწორებები და შეკვეთების ისტორია რჩება.
        ცვლილება მაშინვე აისახება საიტზე და ჩაიწერება ისტორიაში.
      </p>
    </section>
  );
}
