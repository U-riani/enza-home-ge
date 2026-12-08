import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/auth/server";
import { currentStaff } from "@/lib/staff-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Staff sign-in and sign-out (§31.17).
 *
 * The HTTP Basic gate in `src/middleware.ts` is still the perimeter — this
 * route is only reachable through it. What it adds is a name: a session here
 * turns "admin" in the audit trail into a person, and narrows what the panel
 * will do to what that person's role allows.
 *
 * A successful password grant whose user has no active staff row is signed
 * straight back out. A customer account is not an admin account, and the
 * panel must not hold a session that grants nothing.
 */
export async function POST(req: Request) {
  let body: { email?: unknown; password?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!email || !password) {
    return NextResponse.json({ error: "შეიყვანეთ ელფოსტა და პაროლი." }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // one message for a wrong address and a wrong password: which of the two
    // was wrong is not something a sign-in form should confirm
    return NextResponse.json({ error: "ელფოსტა ან პაროლი არასწორია." }, { status: 401 });
  }

  const staff = await currentStaff();
  if (!staff) {
    await supabase.auth.signOut();
    return NextResponse.json(
      { error: "ამ ანგარიშს ადმინ-პანელის უფლება არ აქვს." },
      { status: 403 },
    );
  }

  return NextResponse.json({
    ok: true,
    staff: { email: staff.email, full_name: staff.full_name, role: staff.role },
  });
}

export async function DELETE() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}
