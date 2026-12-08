import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/staff-admin";
import { recordAdminAction } from "@/lib/admin-audit";
import { REQUEST_STATUSES, setRequestStatus, type RequestStatus } from "@/lib/requests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Moves a request along the sales process.
 *
 * Under `/api/admin/`, so `middleware.ts` has already demanded the admin
 * password. The status is checked against the list rather than trusted.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("requests.write");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
  }

  let body: { status?: string; salesComment?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const status = body.status as RequestStatus | undefined;
  if (!status || !REQUEST_STATUSES.includes(status)) {
    return NextResponse.json({ error: "უცნობი სტატუსი." }, { status: 400 });
  }

  const ok = await setRequestStatus(id, status, body.salesComment);
  if (!ok) {
    return NextResponse.json({ error: "შენახვა ვერ მოხერხდა." }, { status: 503 });
  }
  // „who called this customer, and when" — the request table itself has no
  // room for an actor, so the trail every other write already keeps is used
  await recordAdminAction({
    entityType: "request", entityId: id, action: "STATUS",
    field: "status", to: status, by: gate.by,
    reason: body.salesComment ? "კომენტარით" : undefined,
  });
  return NextResponse.json({ ok: true });
}
