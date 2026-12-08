import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/auth/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: "გაიარეთ ავტორიზაცია.",
  NO_CODE: "კოდი არ მოიძებნა — გამოითხოვეთ ახალი.",
  EXPIRED: "კოდს ვადა გაუვიდა — გამოითხოვეთ ახალი.",
  TOO_MANY_ATTEMPTS: "მცდელობების ლიმიტი ამოიწურა — გამოითხოვეთ ახალი კოდი.",
};

/**
 * Checks the code the customer typed.
 *
 * The comparison happens in the database against a hash, with the attempt
 * counter incremented there too, so a wrong guess costs an attempt whatever
 * the caller does next.
 */
export async function POST(req: Request) {
  let body: { phone?: string; code?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const phone = String(body.phone ?? "").trim();
  const code = String(body.code ?? "").trim();
  if (!/^\d{4}$/.test(code)) {
    return NextResponse.json({ ok: false, error: "კოდი ოთხნიშნა უნდა იყოს." }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("verify_phone_code", { p_phone: phone, p_code: code });

  if (error) {
    const key = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    return NextResponse.json(
      { ok: false, error: key ? MESSAGES[key] : "დადასტურება ვერ მოხერხდა." },
      { status: key === "NOT_AUTHENTICATED" ? 401 : 400 },
    );
  }

  return data === true
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ ok: false, error: "კოდი არასწორია." }, { status: 400 });
}
