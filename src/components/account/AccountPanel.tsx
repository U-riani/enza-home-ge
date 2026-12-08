"use client";

import { useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/auth/client";

/**
 * The signed-in customer's own page: name, email, and the phone number the
 * sales team will call.
 *
 * The verification badge is read from the database, never from anything the
 * browser can set — `phone_verified_at` is not even writable by the customer's
 * own key (migration 0008 grants them only the name and phone columns).
 */
export function AccountPanel({
  email,
  firstName,
  lastName,
  phone,
  phoneVerifiedAt,
  smsAvailable,
}: {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  phoneVerifiedAt: string | null;
  smsAvailable: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [phoneValue, setPhoneValue] = useState(phone);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);

  const verified = Boolean(phoneVerifiedAt) && phoneValue.trim() === phone.trim();

  const saveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNote(null);
    const data = new FormData(e.currentTarget);
    const supabase = supabaseBrowser();
    const { data: session } = await supabase.auth.getUser();
    if (!session.user) {
      setError(t("სესია ამოიწურა — შედით თავიდან."));
      setSaving(false);
      return;
    }
    const { error } = await supabase
      .from("customers")
      .update({
        first_name: String(data.get("firstName") || "").trim() || null,
        last_name: String(data.get("lastName") || "").trim() || null,
        phone: phoneValue.trim() || null,
      })
      .eq("id", session.user.id);
    setSaving(false);
    if (error) setError(error.message);
    else {
      setSavedNote(t("შენახულია."));
      router.refresh();
    }
  };

  const sendCode = async () => {
    setOtpBusy(true);
    setOtpError(null);
    try {
      const res = await fetch("/api/auth/phone/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneValue.trim() }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!data.ok) setOtpError(data.error ?? t("ვერ მოხერხდა."));
      else setCodeSent(true);
    } catch {
      setOtpError(t("კავშირი ვერ შედგა."));
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyCode = async () => {
    setOtpBusy(true);
    setOtpError(null);
    try {
      const res = await fetch("/api/auth/phone/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneValue.trim(), code }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!data.ok) setOtpError(data.error ?? t("კოდი არასწორია."));
      else {
        setCodeSent(false);
        setCode("");
        router.refresh();
      }
    } catch {
      setOtpError(t("კავშირი ვერ შედგა."));
    } finally {
      setOtpBusy(false);
    }
  };

  const signOut = async () => {
    await supabaseBrowser().auth.signOut();
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-[620px] py-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="eh-display text-[24px] leading-8">{t("ჩემი ანგარიში")}</h1>
        <button onClick={() => void signOut()} className="text-[12px] font-light underline underline-offset-4">
          {t("გასვლა")}
        </button>
      </div>
      <p className="mt-1 text-[13px] font-light text-black/60">{email}</p>

      <form onSubmit={saveProfile} className="mt-6 border border-line p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium">{t("სახელი")}</span>
            <input name="firstName" defaultValue={firstName} className="eh-input" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium">{t("გვარი")}</span>
            <input name="lastName" defaultValue={lastName} className="eh-input" />
          </label>
        </div>

        <label className="mt-3 block">
          <span className="mb-1 block text-[12px] font-medium">{t("ტელეფონი")}</span>
          <input
            value={phoneValue}
            onChange={(e) => setPhoneValue(e.target.value)}
            inputMode="tel"
            placeholder="+995 5XX XX XX XX"
            className="eh-input"
          />
        </label>

        <p className="mt-2 text-[12px] font-light">
          {verified ? (
            <span className="text-[#1b7a3d]">{t("ნომერი დადასტურებულია ✓")}</span>
          ) : (
            <span className="text-black/55">{t("ნომერი დაუდასტურებელია")}</span>
          )}
        </p>

        {error && <p className="mt-3 text-[12px] text-sale">{error}</p>}
        {savedNote && <p className="mt-3 text-[12px] text-black/70">{savedNote}</p>}

        <button type="submit" disabled={saving} className="eh-btn eh-btn--outlined mt-4">
          {saving ? t("ინახება…") : t("შენახვა")}
        </button>
      </form>

      {!verified && phoneValue.trim().length >= 5 && (
        <div className="mt-4 border border-line p-6">
          <p className="text-[13px] font-medium">{t("ნომრის დადასტურება")}</p>
          <p className="mt-1 text-[12px] font-light leading-5 text-black/60">
            {t("გამოგიგზავნით ოთხნიშნა კოდს SMS-ით. კოდი 5 წუთის განმავლობაში მოქმედებს.")}
          </p>

          {!smsAvailable && (
            <p className="mt-3 bg-surface p-3 text-[12px] font-light leading-5 text-black/70">
              {t("SMS სერვისი ჯერ არ არის კონფიგურირებული, ამიტომ დადასტურება დროებით")}
              {t("შეუძლებელია. ნომერი შენახულია — კონსულტანტი მასზე დაგიკავშირდებათ.")}
            </p>
          )}

          {smsAvailable && !codeSent && (
            <button
              onClick={() => void sendCode()}
              disabled={otpBusy}
              className="eh-btn eh-btn--filled mt-4"
            >
              {otpBusy ? t("იგზავნება…") : t("კოდის გაგზავნა")}
            </button>
          )}

          {smsAvailable && codeSent && (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium">{t("კოდი")}</span>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className="eh-input w-[120px] tracking-[0.4em]"
                />
              </label>
              <button
                onClick={() => void verifyCode()}
                disabled={otpBusy || code.length !== 4}
                className="eh-btn eh-btn--filled"
              >
                {otpBusy ? t("მოწმდება…") : t("დადასტურება")}
              </button>
              <button
                onClick={() => void sendCode()}
                disabled={otpBusy}
                className="text-[12px] font-light underline underline-offset-4"
              >
                {t("ხელახლა გაგზავნა")}
              </button>
            </div>
          )}

          {otpError && <p className="mt-3 text-[12px] text-sale">{otpError}</p>}
        </div>
      )}

    </div>
  );
}
