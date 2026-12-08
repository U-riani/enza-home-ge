"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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
          username: String(data.get("username") || ""),
          password: String(data.get("password") || ""),
        }),
      });
      const json = await res.json() as { ok?: boolean; error?: string };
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
    <form onSubmit={submit} className="w-full max-w-sm rounded-xl border border-line bg-white p-8 shadow-sm">
      <p className="text-center text-[12px] font-semibold uppercase tracking-[0.12em]">ENZA HOME</p>
      <h1 className="mt-3 text-center text-xl font-semibold">ადმინ-პანელი</h1>
      <p className="mt-2 text-center text-[13px] text-black/60">შედით თქვენი ანგარიშით</p>
      <label className="mt-6 block">
        <span className="mb-1 block text-[12px] font-medium">მომხმარებელი</span>
        <input name="username" type="text" inputMode="email" autoComplete="username"
          autoCapitalize="none" spellCheck={false} maxLength={254} required
          className="h-11 w-full rounded-md border border-line-strong px-3 text-[14px] outline-none focus:border-black" />
      </label>
      <label className="mt-4 block">
        <span className="mb-1 block text-[12px] font-medium">პაროლი</span>
        <input name="password" type="password" autoComplete="current-password" required
          className="h-11 w-full rounded-md border border-line-strong px-3 text-[14px] outline-none focus:border-black" />
      </label>
      {error && <p role="alert" className="mt-3 text-[12px] text-sale">{error}</p>}
      <button type="submit" disabled={busy} className="eh-btn eh-btn--filled mt-6 w-full">
        {busy ? "მოწმდება…" : "შესვლა"}
      </button>
    </form>
  );
}
