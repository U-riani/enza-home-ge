import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/auth/server";
import { sendVerificationSms, SMS_CONFIGURED, normalisePhone } from "@/lib/sms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** How the database's own errors read to a customer. */
const MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: "გაიარეთ ავტორიზაცია.",
  INVALID_PHONE: "ნომერი არასწორ ფორმატშია.",
  COOLDOWN: "კოდი ახლახან გაიგზავნა — სცადეთ ერთ წუთში.",
  TOO_MANY_CODES: "ძალიან ბევრი მცდელობა. სცადეთ მოგვიანებით.",
};

/**
 * Issues an SMS code for the signed-in customer's number.
 *
 * The code is generated inside the database, which also enforces the cooldown
 * and the hourly caps (migration 0009), and comes back here once so it can be
 * sent. It is not logged, not returned to the browser, and only its hash is
 * stored.
 */
export async function POST(req: Request) {
  if (!SMS_CONFIGURED) {
    // explicit, because a customer who is told "sent" and then cannot verify
    // has been lied to
    return NextResponse.json(
      { ok: false, error: "SMS სერვისი ჯერ არ არის კონფიგურირებული." },
      { status: 503 },
    );
  }

  let body: { phone?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const phone = String(body.phone ?? "").trim();
  if (!normalisePhone(phone)) {
    return NextResponse.json({ ok: false, error: "ნომერი არასწორ ფორმატშია." }, { status: 400 });
  }

  const supabase = await supabaseServer();
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim()
    || req.headers.get("x-real-ip")
    || null;

  const { data, error } = await supabase.rpc("request_phone_code", { p_phone: phone, p_ip: ip });
  if (error) {
    const key = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    return NextResponse.json(
      { ok: false, error: key ? MESSAGES[key] : "კოდის გაგზავნა ვერ მოხერხდა." },
      { status: key === "NOT_AUTHENTICATED" ? 401 : key === "COOLDOWN" || key === "TOO_MANY_CODES" ? 429 : 400 },
    );
  }

  const sent = await sendVerificationSms(phone, String(data));
  if (!sent.ok) return NextResponse.json({ ok: false, error: sent.error }, { status: 502 });

  return NextResponse.json({ ok: true });
}
