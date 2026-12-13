// Explicit, local operator command; never import this into the website.
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local", quiet: true });

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const email = (process.env.ADMIN_BOOTSTRAP_USERNAME ?? "").trim().toLowerCase();
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";
  const name = (process.env.ADMIN_BOOTSTRAP_NAME ?? "Administrator").trim();
  if (!url || !key || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
      || password.length < 8 || name.length < 2 || name.length > 120) {
    throw new Error("Set the Supabase credentials and ADMIN_BOOTSTRAP_USERNAME / ADMIN_BOOTSTRAP_PASSWORD (8+ characters).");
  }
  if (!process.argv.includes("--apply")) {
    console.log("Target:", new URL(url).hostname, "| Owner:", email);
    console.log("No changes made. Verify the target and rerun with --apply.");
    return;
  }
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const auth = client.auth.admin;
  const { data: rows, error: readError } = await client.from("staff").select("id,role,is_active").eq("email", email);
  if (readError || !rows || rows.length > 1) throw new Error("Could not safely read staff. Verify migration 0020 and database access.");
  if (rows.length === 1) {
    const row = rows[0];
    if (row.role !== "OWNER") throw new Error("Existing staff account is not OWNER. Resolve its role explicitly before proceeding.");
    const { data, error } = await auth.getUserById(row.id);
    if (error || data.user?.email?.toLowerCase() !== email) throw new Error("Existing staff and Auth identities do not match.");
    const { error: resetError } = await auth.updateUserById(row.id, { password, email_confirm: true });
    if (resetError) throw new Error("Owner password could not be reset; check the Auth password policy.");
    const { error: auditError } = await client.rpc("log_staff_password_reset", { p_staff: row.id, p_by: "operator-bootstrap" });
    if (auditError) throw new Error("Password changed, but audit failed. Check the database before retrying.");
    if (!row.is_active) {
      const { error: activeError } = await client.rpc("set_staff_active", { p_staff: row.id, p_active: true, p_by: "operator-bootstrap" });
      if (activeError) throw new Error("Password changed, but activation failed.");
    }
    console.log("Active OWNER ready:", email);
    return;
  }

  const { data, error } = await auth.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: name, staff: true },
  });
  if (error || !data?.user) {
    // Report the Auth API's actual reason, not request headers or credentials.
    if (error) {
      const detail = String(error.message ?? "Unknown Auth error")
        .replaceAll(password, "[REDACTED]")
        .replaceAll(key, "[REDACTED]");
      console.error("Supabase Auth createUser failed:", {
        status: error.status ?? null,
        code: error.code ?? null,
        message: detail,
      });
    }
    throw new Error("Auth user could not be created. If this email already exists, verify ownership and explicitly link it using the documented recovery procedure; no automatic promotion.");
  }
  const { error: addError } = await client.rpc("add_staff", {
    p_id: data.user.id, p_email: email, p_name: name, p_role: "OWNER", p_by: "operator-bootstrap",
  });
  if (addError) {
    throw new Error("Auth account created but staff registration failed. Check the staff row and use the documented recovery procedure; do not blindly delete or retry.");
  }
  console.log("Active OWNER created:", email);
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; });
