"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isSwitchSetting, isTextSetting, TEXT_SETTING_MAX } from "@/lib/settings-types";

/**
 * One website setting (§46).
 *
 * The delivery threshold lives here rather than in the pages, because the cart
 * summary, the checkout summary and the order total all read it — three places
 * that must agree about money.
 */
export function SettingRow({
  settingKey,
  value,
  note, modern = false, readOnly = false,
}: {
  settingKey: string;
  value: string | number;
  note: string | null;
  modern?: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(String(value));
  /**
   * §29 settings are sentences; the delivery ones are money.
   *
   * The input used to strip everything that was not a digit, which would make
   * a Georgian sentence disappear as it was typed. Which keys hold text is
   * declared in `settings-types.ts`, and the server checks the same list —
   * the field below only decides what is comfortable to type into.
   */
  const text = isTextSetting(settingKey);
  // on/off, not a free number: „2" in a field that decides whether this shop
  // takes cards is a typo waiting to happen
  const toggle = isSwitchSetting(settingKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if(readOnly||busy)return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/promotions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setting: settingKey, value: draft }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      router.refresh();
    } catch(e){setError(e instanceof Error?e.message:"კავშირი ვერ შედგა.");} finally {
      setBusy(false);
    }
  };

  return (
    <li className={modern?"ad-card flex flex-wrap items-center gap-3":"flex flex-wrap items-center gap-3 px-4 py-3 text-[12px]"}>
      <span className="w-48 shrink-0 font-medium">{settingKey}</span>
      {toggle ? (
        <select
          disabled={readOnly||busy} aria-label={settingKey}
          value={draft === "1" ? "1" : "0"}
          onChange={(e) => setDraft(e.target.value)}
          className={modern?"ad-control !w-40":"h-8 w-40 border border-line-strong px-2 text-[12px] outline-none focus:border-black"}
        >
          <option value="0">გამორთულია</option>
          <option value="1">ჩართულია</option>
        </select>
      ) : text ? (
        <input
          disabled={readOnly||busy} aria-label={settingKey}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={TEXT_SETTING_MAX}
          className={modern?"ad-control !w-auto min-w-0 flex-1":"h-8 min-w-0 flex-1 border border-line-strong px-2 text-[12px] outline-none focus:border-black"}
        />
      ) : (
        <input
          disabled={readOnly||busy} aria-label={settingKey}
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d.]/g, ""))}
          inputMode="decimal"
          className={modern?"ad-control !w-28":"h-8 w-28 border border-line-strong px-2 text-[12px] outline-none focus:border-black"}
        />
      )}
      {!readOnly&&<button
        onClick={() => void save()}
        disabled={busy || draft === String(value)}
        className={modern?"ad-button ad-button-primary":"eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"}
      >
        შენახვა
      </button>}
      {note && <span className="font-light text-black/55">{note}</span>}
      {error && <span className="text-sale">{error}</span>}
    </li>
  );
}
