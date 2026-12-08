import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import { recordPayment, recordRefund, recordReturn } from "@/lib/settlement-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The database's own refusals, in words an admin can act on. */
const MESSAGES: Record<string, string> = {
  REASON_REQUIRED: "მიზეზი სავალდებულოა.",
  AMOUNT_INVALID: "თანხა არასწორია.",
  NO_ITEMS: "აირჩიეთ ერთი პოზიცია მაინც.",
  ORDER_NOT_FOUND: "შეკვეთა ვერ მოიძებნა.",
  PAYMENT_EXCEEDS_TOTAL: "გადახდა შეკვეთის ჯამს აღემატება.",
  RETURN_EXCEEDS_ORDERED: "დასაბრუნებელი რაოდენობა შეძენილზე მეტია.",
  REFUND_EXCEEDS_OUTSTANDING:
    "დასაბრუნებელი თანხა ვალდებულებაზე მეტია — ჯერ დააფიქსირეთ დაბრუნება ან შეამცირეთ შეკვეთა.",
};

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("finance.write");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
  }

  let body: {
    action?: string; amount?: number; method?: string; reason?: string; reference?: string;
    items?: { order_item_id: string; quantity: number }[];
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const by = gate.by;
  const method = body.method === "TBC" || body.method === "BOG" ? body.method : "CASH";

  try {
    if (body.action === "payment") {
      await recordPayment(id, method, Number(body.amount), String(body.reference ?? ""), by);
    } else if (body.action === "return") {
      const items = (body.items ?? []).filter((i) => Number(i.quantity) > 0);
      await recordReturn(id, items, String(body.reason ?? ""), by);
    } else if (body.action === "refund") {
      await recordRefund(id, Number(body.amount), method, String(body.reason ?? ""), by);
    } else {
      return NextResponse.json({ error: "უცნობი მოქმედება." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const raw = err instanceof AdminDbError ? err.message : "";
    const key = Object.keys(MESSAGES).find((k) => raw.includes(k));
    if (key) return NextResponse.json({ error: MESSAGES[key] }, { status: 400 });

    // a configuration problem must say so: "operation failed" sends an admin
    // looking for a bug in their own data
    if (raw.includes("SUPABASE_SERVICE_ROLE_KEY") || raw.includes("ბაზასთან კავშირი")) {
      return NextResponse.json({ error: raw }, { status: 503 });
    }
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა." }, { status: 503 });
  }
}
