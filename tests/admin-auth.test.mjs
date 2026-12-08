import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("admin does not use a Basic challenge or shared owner fallback", () => {
  const middleware = read("src/middleware.ts");
  const staff = read("src/lib/staff-admin.ts");
  assert.doesNotMatch(middleware, /WWW-Authenticate|ADMIN_PASSWORD|ADMIN_USER/);
  assert.doesNotMatch(staff, /mode: "shared"|staffEnforced/);
  assert.match(staff, /mode: "locked", by: null, role: null/);
  assert.match(staff, /staff\?\.is_active \? staff : null/);
  assert.match(staff, /supabaseServer\(true\)/);
});

test("single username/password form and isolated admin session", () => {
  const form = read("src/components/admin/SignIn.tsx");
  const route = read("src/app/api/admin/session/route.ts");
  const layout = read("src/app/admin/layout.tsx");
  assert.match(form, /name="username"/);
  assert.match(form, /name="password"/);
  assert.doesNotMatch(form, /name="email"/);
  assert.match(route, /signInWithPassword\(\{ email, password \}\)/);
  assert.match(route, /activeStaffById\(data.user.id\)/);
  assert.match(route, /signOut\(\{ scope: "local" \}\)/);
  assert.match(layout, /if \(who.mode === "locked"\)/);
  assert.match(read("src/lib/auth/server.ts"), /name: ADMIN_COOKIE, httpOnly: true/);
  assert.match(read("src/middleware.ts"), /name: ADMIN_COOKIE, httpOnly: true/);
});

test("staff management RPCs are service role only", () => {
  const sql = read("supabase/migrations/0042_staff_auth_hardening.sql");
  for (const fn of ["add_staff", "set_staff_role", "set_staff_active", "log_staff_password_reset"]) {
    assert.match(sql, new RegExp("revoke all on function public\\." + fn + "\\([^;]+\\) from public, anon, authenticated;"));
    assert.match(sql, new RegExp("grant execute on function public\\." + fn + "\\([^;]+\\) to service_role;"));
  }
});
