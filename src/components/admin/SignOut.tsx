"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SignOut({ label }: { label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      onClick={async () => {
        setBusy(true);
        await fetch("/api/admin/session", { method: "DELETE" }).catch(() => {});
        setBusy(false);
        router.refresh();
      }}
      disabled={busy}
      className="text-black/55 underline hover:text-enza-blue-deep"
    >
      {busy ? "…" : label}
    </button>
  );
}
