import "server-only";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { ADMIN_DB_READY, countAdmin, rpcAdmin, selectAdmin } from "@/lib/admin-db";
import { currentUser } from "@/lib/auth/server";
import { can, type Permission, type Role } from "@/lib/admin-roles";

/**
 * Who is using the admin panel, and what they may do (§31.17).
 *
 * THE BOOTSTRAP RULE. While no active staff row exists, whoever passed the
 * Basic gate is the shared "admin" with every permission — which is exactly
 * how the panel has always worked. As soon as one active staff row exists,
 * a staff session is required and permissions are enforced. That ordering is
 * what lets this ship without a window in which nobody can get in.
 *
 * Every answer here is per-request cached, because the layout, the page and
 * sometimes a route all ask the same question while serving one screen.
 */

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
  /** no accounts yet: the shared Basic password is the identity */
  | { mode: "shared"; by: string; role: Role; staff: null }
  /** signed in as a named person */
  | { mode: "staff"; by: string; role: Role; staff: Staff }
  /** accounts exist, but this request has no staff session */
  | { mode: "locked"; by: null; role: null; staff: null };

/**
 * Whether named accounts govern this panel — and what to assume when the
 * question cannot be answered.
 *
 * 🔴 THIS USED TO FAIL OPEN. A failed count was turned into `0` and therefore
 * into "no accounts exist", which hands the caller `mode: "shared"` with the
 * OWNER role. So a database that merely stopped answering — a rotated key, a
 * network blip — would have UPGRADED every visitor past the shared password
 * to full ownership, on a panel where named accounts were in force. Found in
 * the honesty sweep of the admin's silent fallbacks.
 *
 * The two cases are different and are now kept apart:
 *
 *   · NO KEY AT ALL — a fresh deployment that has never had accounts. Shared
 *     mode is the documented, intended state;
 *   · KEY PRESENT, READ FAILED — the panel cannot know, so it assumes the
 *     stricter answer: accounts ARE enforced, and a request without a staff
 *     session is locked out until the database answers again.
 */
export const staffEnforced = cache(async (): Promise<boolean> => {
  if (!ADMIN_DB_READY) return false;
  try {
    const n = await countAdmin("staff?select=id&is_active=eq.true");
    return (n ?? 0) > 0;
  } catch {
    return true; // fail closed
  }
});

/**
 * The staff row for the signed-in auth user.
 *
 * Read with the service role on purpose: a session must not be able to read
 * the table that decides what that session may do, so `staff` has RLS with no
 * policies and this is the only path to it.
 */
export const currentStaff = cache(async (): Promise<Staff | null> => {
  if (!ADMIN_DB_READY) return null;
  const user = await currentUser();
  if (!user) return null;
  // honest-read-ok: an unreadable staff row means „not signed in", and with
  // `staffEnforced` failing closed that locks the panel rather than opening it
  const rows = await selectAdmin<Staff[]>(
    `staff?id=eq.${user.id}&select=id,email,full_name,role,is_active&limit=1`,
  ).catch(() => []);
  const staff = rows[0];
  return staff && staff.is_active ? staff : null;
});

export const identity = cache(async (): Promise<Identity> => {
  const staff = await currentStaff();
  if (staff) return { mode: "staff", by: staff.email, role: staff.role, staff };
  const enforced = await staffEnforced();
  if (!enforced) return { mode: "shared", by: "admin", role: "OWNER", staff: null };
  return { mode: "locked", by: null, role: null, staff: null };
});

export type Gate =
  | { ok: true; by: string; role: Role; mode: "shared" | "staff" }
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
    // an existing customer account with this address is a legitimate case:
    // link the staff row to it rather than refusing
    const found = await auth.listUsers({ page: 1, perPage: 200 });
    const match = found.data?.users.find(
      (u) => u.email?.toLowerCase() === email.toLowerCase(),
    );
    if (!match) return { ok: false, error: error?.message ?? "ანგარიში ვერ შეიქმნა." };
    await rpcAdmin("add_staff", {
      p_id: match.id, p_email: email, p_name: name, p_role: role, p_by: by,
    });
    return { ok: true };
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
