"use client";

import { useState } from "react";
import { formatDateTime } from "@/lib/format";
import { useRouter } from "next/navigation";
import { ROLES, ROLE_LABEL, ROLE_NOTE, type Role } from "@/lib/admin-roles";

export type StaffView = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  changes_made: number;
};

/**
 * Accounts, roles and the one recovery path there is (§31.17).
 *
 * The role select writes immediately rather than behind a Save button: the
 * list is short, the change is audited, and a form that batches permission
 * changes is a form where one wrong row goes unnoticed.
 */
export function StaffPanel({
  staff, meEmail, enforced,
}: {
  staff: StaffView[];
  meEmail: string | null;
  enforced: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [resetting, setResetting] = useState<string | null>(null);
  const [password, setPassword] = useState("");

  const send = async (payload: Record<string, unknown>, message: string) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) { setError(json.error ?? "ვერ შესრულდა."); return false; }
      setDone(message);
      setOpen(false);
      setResetting(null);
      setPassword("");
      router.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const owners = staff.filter((s) => s.role === "OWNER" && s.is_active).length;

  return (
    <div className="space-y-5">
      {!enforced && (
        <div className="border border-[#cfe0f5] bg-[#eff5fd] p-4 text-[12px] font-light leading-5 text-[#13406e]">
          <p className="font-medium">პანელი ჯერ საერთო პაროლით მუშაობს.</p>
          <p className="mt-1">
            შექმენით პირველი ანგარიში როლით „მფლობელი". ამის შემდეგ პანელში შესვლა
            ანგარიშით გახდება სავალდებულო, ხოლო ისტორიაში „admin"-ის ნაცვლად ადამიანის
            ელფოსტა დაიწერება. HTTP Basic პაროლი უცვლელად რჩება — ის პერიმეტრია.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => setOpen((v) => !v)}
          className="eh-btn eh-btn--filled !h-9 !px-4 !text-[12px]"
        >
          ანგარიშის დამატება
        </button>
        {error && <p className="text-[12px] text-sale">{error}</p>}
        {done && <p className="text-[12px] text-black/70">{done}</p>}
      </div>

      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void send({
              action: "create",
              email: String(data.get("email") || ""),
              name: String(data.get("name") || ""),
              role: String(data.get("role") || "SALES"),
              password: String(data.get("password") || ""),
            }, "ანგარიში შეიქმნა — გადაეცით პაროლი პირადად.");
          }}
          className="grid gap-3 border border-line bg-surface p-4 sm:grid-cols-2"
        >
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">სახელი</span>
            <input name="name" required minLength={2}
              className="h-9 w-full border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">ელფოსტა</span>
            <input name="email" type="email" required autoComplete="off"
              className="h-9 w-full border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">როლი</span>
            <select name="role" defaultValue="SALES"
              className="h-9 w-full border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black">
              {ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABEL[r]}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">
              პირველი პაროლი (მინ. 10 სიმბოლო)
            </span>
            <input name="password" type="password" required minLength={10} autoComplete="new-password"
              className="h-9 w-full border border-line-strong px-2 text-[12px] outline-none focus:border-black" />
          </label>
          <p className="text-[11px] font-light leading-5 text-black/55 sm:col-span-2">
            დასადასტურებელი წერილი არ იგზავნება — SMTP ამ პროექტზე კონფიგურირებული არ არის,
            ამიტომ ანგარიში მაშინვე მუშაობს და პაროლს თქვენ გადასცემთ. პაროლი არსად არ ჩანს
            და ისტორიაში არ იწერება.
          </p>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy}
              className="eh-btn eh-btn--filled !h-9 !px-4 !text-[12px]">
              შექმნა
            </button>
          </div>
        </form>
      )}

      {staff.length === 0 ? (
        <div className="border border-line py-12 text-center text-[13px] font-light text-black/55">
          ანგარიში ჯერ არ არის.
        </div>
      ) : (
        <ul className="divide-y divide-line border border-line text-[12px]">
          {staff.map((s) => (
            <li key={s.id} className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="min-w-[180px] flex-1">
                  <span className={s.is_active ? "font-medium" : "font-medium text-black/55 line-through"}>
                    {s.full_name}
                  </span>
                  {s.email === meEmail && (
                    <span className="ml-2 text-[10px] uppercase tracking-[0.06em] text-black/55">
                      ეს თქვენ ხართ
                    </span>
                  )}
                  <span className="block text-[11px] font-light text-black/55">
                    {s.email}
                    {s.last_sign_in_at
                      ? ` · ბოლო შესვლა ${formatDateTime(s.last_sign_in_at)}`
                      : " · ჯერ არ შესულა"}
                    {s.changes_made > 0 && ` · ${s.changes_made} ცვლილება`}
                  </span>
                </span>

                <select
                  value={s.role}
                  disabled={busy || !s.is_active}
                  onChange={(e) =>
                    void send(
                      { action: "role", id: s.id, role: e.target.value },
                      `${s.full_name}: როლი შეიცვალა.`,
                    )
                  }
                  className="h-8 border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                  ))}
                </select>

                <button
                  onClick={() =>
                    void send(
                      { action: "active", id: s.id, active: !s.is_active },
                      s.is_active ? `${s.full_name}: გაითიშა.` : `${s.full_name}: ჩაირთო.`,
                    )
                  }
                  disabled={busy}
                  className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
                >
                  {s.is_active ? "გათიშვა" : "ჩართვა"}
                </button>

                <button
                  onClick={() => { setResetting(resetting === s.id ? null : s.id); setPassword(""); }}
                  disabled={busy}
                  className="text-[11px] underline hover:text-enza-blue-deep"
                >
                  პაროლის შეცვლა
                </button>
              </div>

              <p className="text-[11px] font-light text-black/55">{ROLE_NOTE[s.role]}</p>

              {resetting === s.id && (
                <div className="flex flex-wrap items-end gap-2 bg-surface p-3">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium">ახალი პაროლი</span>
                    <input
                      type="password"
                      value={password}
                      minLength={10}
                      autoComplete="new-password"
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-8 w-56 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
                    />
                  </label>
                  <button
                    onClick={() =>
                      void send(
                        { action: "password", id: s.id, password },
                        `${s.full_name}: პაროლი შეიცვალა — გადაეცით პირადად.`,
                      )
                    }
                    disabled={busy || password.length < 10}
                    className="eh-btn eh-btn--filled !h-8 !px-3 !text-[11px]"
                  >
                    შენახვა
                  </button>
                  <p className="text-[11px] font-light text-black/55">
                    ფაქტი ისტორიაში ჩაიწერება, პაროლი — არა.
                  </p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {owners === 1 && (
        <p className="text-[11px] font-light text-black/55">
          აქტიური მფლობელი ერთია. ბაზა უარს ამბობს ბოლო მფლობელის გათიშვაზე ან როლის
          შემცირებაზე — წინააღმდეგ შემთხვევაში უფლებების მიცემა ვერავის შეეძლებოდა.
        </p>
      )}
    </div>
  );
}
