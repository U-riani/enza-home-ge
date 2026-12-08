"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Staff sign-in, shown inside the panel (§31.17).
 *
 * Deliberately not a replacement for the Basic gate: whoever reaches this
 * form has already passed it. What signing in changes is the name written
 * into the audit trail and the set of things the panel will do.
 */
export function SignIn() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const data = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") || ""),
          password: String(data.get("password") || ""),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "შესვლა ვერ მოხერხდა.");
        return;
      }
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm border border-line bg-white p-6">
      <p className="text-[15px] font-semibold">შესვლა</p>
      <p className="mt-1 text-[12px] font-light leading-5 text-black/60">
        ადმინ-პანელს ანგარიშები აქვს. შედით თქვენი ელფოსტითა და პაროლით — ყველა
        ცვლილება თქვენს სახელზე ჩაიწერება.
      </p>

      <label className="mt-4 block">
        <span className="mb-1 block text-[11px] font-medium">ელფოსტა</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          className="h-9 w-full border border-line-strong px-2 text-[13px] outline-none focus:border-black"
        />
      </label>
      <label className="mt-3 block">
        <span className="mb-1 block text-[11px] font-medium">პაროლი</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="h-9 w-full border border-line-strong px-2 text-[13px] outline-none focus:border-black"
        />
      </label>

      <button type="submit" disabled={busy} className="eh-btn eh-btn--filled mt-4 w-full">
        {busy ? "მოწმდება…" : "შესვლა"}
      </button>

      {error && <p className="mt-3 text-[12px] text-sale">{error}</p>}

      {/* The recovery procedure has to be HERE. On the staff page it would be
          behind the one screen a locked-out owner cannot reach — and everyone
          who sees this form has already passed the Basic gate. */}
      <p className="mt-5 border-t border-line pt-3 text-[11px] font-light leading-5 text-black/55">
        თუ ვერავინ შემოდის: Supabase → SQL Editor →{" "}
        <code className="bg-surface px-1">update public.staff set is_active = false;</code>{" "}
        — პანელი დაბრუნდება საერთო-პაროლის რეჟიმში. პაროლის შეცვლა Authentication →
        Users-შიც შეიძლება.
      </p>
    </form>
  );
}
