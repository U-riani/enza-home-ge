"use client";

import { useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/auth/client";

/**
 * Choosing a new password after a reset link (§4).
 *
 * This existed nowhere: the recovery link signed the customer in and then left
 * them on their account page with no way to actually change the password, so
 * the reset could never be completed. Shown when the callback reports a
 * recovery link, and always available from the account page.
 */
export function NewPassword({ highlight = false }: { highlight?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const password = String(data.get("password") || "");
    const again = String(data.get("again") || "");
    if (password.length < 8) {
      setError(t("პაროლი მინიმუმ 8 სიმბოლო უნდა იყოს."));
      return;
    }
    if (password !== again) {
      setError(t("პაროლები არ ემთხვევა."));
      return;
    }
    setBusy(true);
    setError(null);
    const supabase = supabaseBrowser();
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) {
      setError(
        /session|JWT|expired/i.test(err.message)
          ? t("ბმულის მოქმედების დრო ამოიწურა — მოითხოვეთ ახალი.")
          : err.message,
      );
      return;
    }
    setDone(true);
    router.refresh();
  };

  return (
    <form
      onSubmit={submit}
      className={`mt-6 border p-5 ${highlight ? "border-black bg-surface" : "border-line"}`}
    >
      <p className="text-[14px] font-semibold">{t("პაროლის შეცვლა")}</p>
      {highlight && (
        <p className="mt-1 text-[12px] font-light text-black/65">
          {t("აირჩიეთ ახალი პაროლი — ამის შემდეგ ამ პაროლით შეხვალთ.")}
        </p>
      )}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">{t("ახალი პაროლი")}</span>
          <input
            name="password" type="password" autoComplete="new-password" minLength={8} required
            className="h-10 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium">{t("გაიმეორეთ")}</span>
          <input
            name="again" type="password" autoComplete="new-password" minLength={8} required
            className="h-10 w-full border border-line-strong px-3 text-[13px] outline-none focus:border-black"
          />
        </label>
      </div>
      <button type="submit" disabled={busy} className="eh-btn eh-btn--outlined mt-3 !h-9 !px-4 !text-[12px]">
        {busy ? t("ინახება…") : t("შენახვა")}
      </button>
      {done && <p className="mt-2 text-[12px] text-black/70">{t("პაროლი შეიცვალა.")}</p>}
      {error && <p className="mt-2 text-[12px] text-sale">{error}</p>}
    </form>
  );
}
