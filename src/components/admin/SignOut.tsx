"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SignOut({ label }: { label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <button
      onClick={async () => {
        setBusy(true);
        setError(false);
        try {
          const res = await fetch("/api/admin/session", { method: "DELETE" });
          if (!res.ok) throw new Error("logout failed");
          router.refresh();
        } catch {
          setError(true);
        } finally {
          setBusy(false);
        }
      }}
      disabled={busy}
      className="text-black/55 underline hover:text-enza-blue-deep"
    >
      {busy ? "…" : error ? "სცადეთ თავიდან" : label}
    </button>
  );
}
