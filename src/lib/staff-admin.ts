import "server-only";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { ADMIN_DB_READY, rpcAdmin, selectAdmin } from "@/lib/admin-db";
import { supabaseServer } from "@/lib/auth/server";
import { can, type Permission, type Role } from "@/lib/admin-roles";

/** Named staff sessions are mandatory, including on an empty database. */

export type Staff = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
};

export type StaffListRow = Staff & {
  created_by: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  email_confirmed_at: string | null;
  changes_made: number;
};

export type Identity =
  | { mode: "staff"; by: string; role: Role; staff: Staff }
  | { mode: "locked"; by: null; role: null; staff: null };

/** Only a verified auth user with an active staff row may access the panel. */
export async function activeStaffById(id: string): Promise<Staff | null> {
  if (!ADMIN_DB_READY || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  // honest-read-ok: failure denies access.
  const rows = await selectAdmin<Staff[]>(
    `staff?id=eq.${id}&select=id,email,full_name,role,is_active&limit=1`,
  ).catch(() => []);
  const staff = rows[0];
  return staff?.is_active ? staff : null;
}

export const currentStaff = cache(async (): Promise<Staff | null> => {
  if (!ADMIN_DB_READY) return null;
  try {
    const supabase = await supabaseServer(true);
    const { data, error } = await supabase.auth.getUser();
    return error || !data.user ? null : await activeStaffById(data.user.id);
  } catch {
    return null;
  }
});

export const identity = cache(async (): Promise<Identity> => {
  const staff = await currentStaff();
  return staff
    ? { mode: "staff", by: staff.email, role: staff.role, staff }
    : { mode: "locked", by: null, role: null, staff: null };
});

export type Gate =
  | { ok: true; by: string; role: Role; mode: "staff" }
  | { ok: false; status: 401 | 403; error: string };

/**
 * The check every write route makes before it writes.
 *
 * Returns the name to record in the audit trail, which is the other half of
 * §31.17: until now every change was attributed to "admin", because that was
 * the only thing the panel knew.
 */
export async function requirePermission(permission: Permission): Promise<Gate> {
  const who = await identity();
  if (who.mode === "locked") {
    return { ok: false, status: 401, error: "შედით თქვენი ანგარიშით." };
  }
  if (!can(who.role, permission)) {
    return {
      ok: false,
      status: 403,
      error: "ამ მოქმედების უფლება არ გაქვთ — მიმართეთ ანგარიშის მფლობელს.",
    };
  }
  return { ok: true, by: who.by, role: who.role, mode: who.mode };
}

/**
 * The active staff, for the consultant picker on an order.
 *
 * E-mail, name and role only — no auth columns, nothing from `auth.users`.
 * The list is deliberately the SAME source the database checks against in
 * `set_order_consultant`, so the panel cannot offer a choice the database
 * will then refuse.
 *
 * Empty is a meaningful answer, not a failure: before the first account is
 * created there is nobody to assign, which is the one case where the
 * consultant field is not required (migration 0032).
 */
export type Consultant = { email: string; name: string; role: Role };

export const consultants = cache(async (): Promise<Consultant[]> => {
  if (!ADMIN_DB_READY) return [];
  // honest-read-ok: an unreadable list renders the field disabled with a
  // note, and the database still refuses a status move without a consultant
  const rows = await selectAdmin<{ email: string; full_name: string; role: Role }[]>(
    "staff?is_active=eq.true&select=email,full_name,role&order=full_name",
  ).catch(() => []);
  return rows.map((r) => ({ email: r.email, name: r.full_name, role: r.role }));
});

// ---------------------------------------------------------------------
// management (§31.17) — all of it behind `staff.manage`
// ---------------------------------------------------------------------

export function listStaff() {
  return selectAdmin<StaffListRow[]>("v_admin_staff?select=*&order=created_at");
}

/** The Supabase Admin API, which is the only way to create a user without email. */
function adminAuth() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } }).auth.admin;
}

/**
 * Creates the auth user and the staff row.
 *
 * `email_confirm: true` is deliberate: Supabase custom SMTP is not configured
 * on this project, so a confirmation email would never arrive and the account
 * would be unusable. The owner hands out the first password instead.
 */
export async function createStaff(
  email: string, password: string, name: string, role: Role, by: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = adminAuth();
  if (!auth) return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY არ არის კონფიგურირებული." };

  /**
   * 🔴 FAILS CLOSED. This used to `.catch(() => [])`, which turns „I could not
   * check" into „the address is free" — and the next line creates an account.
   * A duplicate staff row is not something to guess at.
   */
  let existing: { id: string }[];
  try {
    existing = await selectAdmin<{ id: string }[]>(
      `staff?email=eq.${encodeURIComponent(email)}&select=id&limit=1`,
    );
  } catch {
    return { ok: false, error: "ვერ შემოწმდა, არსებობს თუ არა ეს ელფოსტა — სცადეთ თავიდან." };
  }
  if (existing.length > 0) return { ok: false, error: "ეს ელფოსტა უკვე დამატებულია." };

  const { data, error } = await auth.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name, staff: true },
  });
  if (error || !data.user) {
    // Never silently grant staff access to an existing storefront account.
    return { ok: false, error: "ანგარიში ვერ შეიქმნა — შესაძლოა ელფოსტა უკვე გამოიყენება." };
  }

  await rpcAdmin("add_staff", {
    p_id: data.user.id, p_email: email, p_name: name, p_role: role, p_by: by,
  });
  return { ok: true };
}

export function setStaffRole(id: string, role: Role, by: string) {
  return rpcAdmin("set_staff_role", { p_staff: id, p_role: role, p_by: by });
}

export function setStaffActive(id: string, active: boolean, by: string) {
  return rpcAdmin("set_staff_active", { p_staff: id, p_active: active, p_by: by });
}

/**
 * Sets a new password for an account.
 *
 * Without custom SMTP there is no "forgot password" email on this project, so
 * the owner resetting it here is the whole recovery path. It is audited like
 * any other staff change — but the password itself is never recorded.
 */
export async function setStaffPassword(
  id: string, password: string, by: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = adminAuth();
  if (!auth) return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY არ არის კონფიგურირებული." };
  const { error } = await auth.updateUserById(id, { password });
  if (error) return { ok: false, error: error.message };
  await rpcAdmin("log_staff_password_reset", { p_staff: id, p_by: by });
  return { ok: true };
}
