import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { AdminDbError } from "@/lib/admin-db";
import { setApexNumber, setConsultant, setStatus } from "@/lib/orders-admin";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/order-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The three things the sales team does to an order before the ERP: name the
 * consultant responsible for it (owner's request, 2026-11-13), move its
 * status (§27) and record the APEX number they created by hand (§28).
 *
 * Cancelling requires a reason, because releasing stock and telling a customer
 * "no" are both things someone has to be able to explain afterwards.
 *
 * THE CONSULTANT IS WRITTEN FIRST, on purpose. A single click from the screen
 * sends both the consultant and the new status; the database refuses a status
 * move on an order with no consultant once staff accounts exist (0032), so
 * the order of these two calls is what makes that one click work. If the
 * consultant write fails the status is untouched, which is the safe half to
 * lose — nothing has moved and the message says why.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("orders.write");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
  }

  let body: { status?: string; reason?: string; apexNumber?: string; consultant?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const by = gate.by;

  try {
    const consultant = String(body.consultant ?? "").trim();
    if (consultant) {
      await setConsultant(id, consultant, by);
    }
    if (typeof body.apexNumber === "string") {
      await setApexNumber(id, body.apexNumber, by);
    }
    if (body.status) {
      const status = body.status as OrderStatus;
      if (!ORDER_STATUSES.includes(status)) {
        return NextResponse.json({ error: "უცნობი სტატუსი." }, { status: 400 });
      }
      const reason = String(body.reason ?? "").trim();
      if (status === "CANCELLED" && reason.length < 3) {
        return NextResponse.json({ error: "გაუქმებისთვის მიზეზი სავალდებულოა." }, { status: 400 });
      }
      await setStatus(id, status, by, reason);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    /**
     * The database's two consultant refusals are the user's own mistake, not
     * a server fault, and they have to read as such: a 503 with „could not
     * save" would send someone looking for an outage that is not there.
     */
    const raw = err instanceof AdminDbError ? err.message : "";
    if (raw.includes("CONSULTANT_REQUIRED")) {
      return NextResponse.json(
        { error: "მონიშნეთ კონსულტანტი — სტატუსის შეცვლა უპასუხისმგებლო შეკვეთაზე არ ინახება." },
        { status: 400 },
      );
    }
    if (raw.includes("CONSULTANT_NOT_STAFF")) {
      return NextResponse.json(
        { error: "ასეთი აქტიური თანამშრომელი არ არსებობს — სია განახლეთ გვერდის გადატვირთვით." },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: err instanceof AdminDbError ? err.message : "ვერ შეინახა." },
      { status: 503 },
    );
  }
}
