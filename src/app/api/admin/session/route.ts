import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/auth/server";
import { activeStaffById } from "@/lib/staff-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  return !origin || origin === new URL(req.url).origin;
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return reply({ error: "არასწორი მოთხოვნა." }, 403);
  let body: { username?: unknown; password?: unknown } | null;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "არასწორი მოთხოვნა." }, 400);
  }
  const email = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password || email.length > 254 || password.length > 1024) {
    return reply({ error: "შეიყვანეთ მომხმარებელი და პაროლი." }, 400);
  }

  try {
    const supabase = await supabaseServer(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      return reply({ error: "მომხმარებელი ან პაროლი არასწორია." }, 401);
    }
    const staff = await activeStaffById(data.user.id);
    if (!staff) {
      await supabase.auth.signOut({ scope: "local" });
      return reply({ error: "მომხმარებელი ან პაროლი არასწორია." }, 401);
    }
    return reply({ ok: true });
  } catch {
    return reply({ error: "შესვლა ვერ მოხერხდა. სცადეთ თავიდან." }, 503);
  }
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return reply({ error: "არასწორი მოთხოვნა." }, 403);
  try {
    const supabase = await supabaseServer(true);
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) return reply({ error: "გასვლა ვერ მოხერხდა." }, 503);
    return reply({ ok: true });
  } catch {
    return reply({ error: "გასვლა ვერ მოხერხდა." }, 503);
  }
}
