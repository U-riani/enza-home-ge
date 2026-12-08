"use client";

import { useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/auth/client";
import { usePromotion, promotionFigure } from "@/lib/SiteConfigProvider";
import {
  CONSENT_TEXT, consentBlock, consentError, consentMetadata,
} from "@/lib/consent";

type Mode = "signin" | "signup" | "reset";

/**
 * Sign in, register, or ask for a password reset.
 *
 * Google and Facebook are deliberately NOT rendered here. Those providers are
 * switched off in the project until the owner registers the apps, and a button
 * that opens a Supabase error page is worse than no button. They appear by
 * themselves once `NEXT_PUBLIC_AUTH_PROVIDERS` lists them.
 */
export function AuthForms({ smsAvailable = false }: { smsAvailable?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const promo = usePromotion("account");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /**
   * Consent to notifications (owner's request, 2026-11-14).
   *
   * Starts UNticked on purpose: a box that arrives already ticked records a
   * click nobody made. The registration button stays disabled until it is
   * ticked, and `handle_new_user` (0035) refuses the sign-up anyway if
   * anything gets past this form.
   */
  const [consent, setConsent] = useState(false);

  const providers = (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p === "google" || p === "facebook");

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const data = new FormData(e.currentTarget);
    const email = String(data.get("email") || "").trim();
    const password = String(data.get("password") || "");
    const supabase = supabaseBrowser();

    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.refresh();
      } else if (mode === "signup") {
        const missing = consentBlock(consent);
        if (missing) { setError(missing); return; }
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              first_name: String(data.get("firstName") || "").trim(),
              last_name: String(data.get("lastName") || "").trim(),
              // travels to `handle_new_user`, which stores the date and the
              // wording version on the customer — and refuses without it
              ...consentMetadata(consent),
            },
          },
        });
        if (error) throw error;
        setNotice(t("გამოგიგზავნეთ წერილი — დაადასტურეთ მისამართი და შემდეგ შედით."));
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/callback`,
        });
        if (error) throw error;
        setNotice(t("თუ ასეთი მისამართი არსებობს, პაროლის აღდგენის ბმული გაიგზავნა."));
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      // the database's own refusal, said in the customer's language
      setError(consentError(raw) ?? (raw || t("ვერ მოხერხდა — სცადეთ თავიდან.")));
    } finally {
      setBusy(false);
    }
  };

  const oauth = async (provider: "google" | "facebook") => {
    const supabase = supabaseBrowser();
    await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  };

  return (
    <div className="mx-auto max-w-[460px] py-6">
      <div className="border border-line p-8">
        <h1 className="eh-display text-[24px] leading-8">
          {mode === "signin" ? t("შესვლა") : mode === "signup" ? t("რეგისტრაცია") : t("პაროლის აღდგენა")}
        </h1>

        <form onSubmit={onSubmit} className="mt-6 space-y-3">
          {mode === "signup" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("სახელი")}>
                <input name="firstName" className="eh-input" />
              </Field>
              <Field label={t("გვარი")}>
                <input name="lastName" className="eh-input" />
              </Field>
            </div>
          )}

          <Field label={t("ელფოსტა*")}>
            <input name="email" type="email" required autoComplete="email" className="eh-input" />
          </Field>

          {mode !== "reset" && (
            <Field label={t("პაროლი*")}>
              <input
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                className="eh-input"
              />
            </Field>
          )}

          {/* Owner's request, 2026-11-14: the registration cannot be finished
              without this. Required in three places — the input's own
              `required`, the disabled button, and `handle_new_user` (0035),
              which refuses a sign-up that reaches Supabase without it. */}
          {mode === "signup" && (
            <label className="flex gap-2 pt-1 text-[12px] font-light leading-5">
              <input
                type="checkbox"
                name="consent"
                required
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-[3px] h-4 w-4 shrink-0 accent-black"
              />
              <span>
                {CONSENT_TEXT} <span className="text-sale">*</span>
              </span>
            </label>
          )}

          {error && <p className="text-[12px] text-sale">{error}</p>}
          {notice && <p className="text-[12px] text-black/70">{notice}</p>}

          <button
            type="submit"
            disabled={busy || (mode === "signup" && !consent)}
            className="eh-btn eh-btn--filled w-full disabled:opacity-45"
          >
            {busy ? t("მუშავდება…") : mode === "signin" ? t("შესვლა") : mode === "signup" ? t("რეგისტრაცია") : t("ბმულის გაგზავნა")}
          </button>
        </form>

        {providers.length > 0 && (
          <div className="mt-5 space-y-2 border-t border-line pt-5">
            {providers.map((p) => (
              <button
                key={p}
                onClick={() => void oauth(p as "google" | "facebook")}
                className="eh-btn eh-btn--outlined w-full"
              >
                {p === "google" ? t("Google-ით შესვლა") : t("Facebook-ით შესვლა")}
              </button>
            ))}
          </div>
        )}

        <div className="mt-5 flex flex-wrap justify-between gap-3 border-t border-line pt-5 text-[12px] font-light">
          {mode !== "signin" && (
            <button onClick={() => setMode("signin")} className="underline underline-offset-4">
              {t("უკვე მაქვს ანგარიში")}
            </button>
          )}
          {mode !== "signup" && (
            <button
              onClick={() => { setMode("signup"); setConsent(false); setError(null); }}
              className="underline underline-offset-4"
            >
              {t("ანგარიშის შექმნა")}
            </button>
          )}
          {mode !== "reset" && (
            <button onClick={() => setMode("reset")} className="underline underline-offset-4 text-black/55">
              {t("პაროლი დამავიწყდა")}
            </button>
          )}
        </div>
      </div>

      {promo && (
        <p className="mt-4 border border-line bg-surface p-3 text-center text-[12px] font-light leading-5">
          <strong className="font-medium">{t(promo.title)}</strong>
          {promo.body ? ` — ${t(promo.body)}` : ""}{" "}
          <span className="font-medium">{promotionFigure(promo)}</span>
        </p>
      )}

      {/* §5.2 asks for a verified number at checkout, and this promised one —
          while the checkout accepted unverified numbers, because no SMS
          provider is configured and nobody can verify at all. The promise is
          now made only when it can be kept; `phone-gate.ts` reads the same
          condition, so the sentence and the rule turn on together. */}
      {smsAvailable && (
        <p className="mt-4 text-center text-[11px] font-light leading-4 text-black/55">
          {t("რეგისტრაციის შემდეგ ტელეფონის ნომრის დადასტურებას მოგთხოვთ — ეს საჭიროა")}
          {t("შეკვეთის გასაფორმებლად.")}
        </p>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium">{label}</span>
      {children}
    </label>
  );
}
