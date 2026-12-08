import { NextResponse } from "next/server";
import { AdminDbError } from "@/lib/admin-db";
import { ROLES, type Role } from "@/lib/admin-roles";
import {
  createStaff, requirePermission, setStaffActive, setStaffPassword, setStaffRole,
} from "@/lib/staff-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGES: Record<string, string> = {
  AUTH_USER_NOT_FOUND: "ავტორიზაციის ანგარიში ვერ მოიძებნა.",
  STAFF_NOT_FOUND: "თანამშრომელი ვერ მოიძებნა.",
  LAST_OWNER:
    "ეს ერთადერთი აქტიური მფლობელია — სხვას ვერავინ მისცემს უფლებებს. " +
    "ჯერ დანიშნეთ მეორე მფლობელი.",
};

/** Creating accounts and changing roles (§31.17). Behind `staff.manage`. */
export async function POST(req: Request) {
  const gate = await requirePermission("staff.manage");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: {
    action?: string; id?: string; email?: string; name?: string;
    role?: string; password?: string; active?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const role = ROLES.includes(body.role as Role) ? (body.role as Role) : null;
  const id = String(body.id ?? "");
  const idLooksRight = /^[0-9a-f-]{36}$/i.test(id);

  try {
    if (body.action === "create") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const name = String(body.name ?? "").trim();
      const password = String(body.password ?? "");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return NextResponse.json({ error: "ელფოსტა არასწორია." }, { status: 400 });
      }
      if (name.length < 2) {
        return NextResponse.json({ error: "მიუთითეთ სახელი." }, { status: 400 });
      }
      if (password.length < 10) {
        return NextResponse.json(
          { error: "პაროლი მინიმუმ 10 სიმბოლო უნდა იყოს." }, { status: 400 },
        );
      }
      if (!role) return NextResponse.json({ error: "აირჩიეთ როლი." }, { status: 400 });

      const result = await createStaff(email, password, name, role, gate.by);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    if (!idLooksRight) {
      return NextResponse.json({ error: "არასწორი იდენტიფიკატორი." }, { status: 400 });
    }

    if (body.action === "role") {
      if (!role) return NextResponse.json({ error: "აირჩიეთ როლი." }, { status: 400 });
      await setStaffRole(id, role, gate.by);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "active") {
      await setStaffActive(id, body.active === true, gate.by);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "password") {
      const password = String(body.password ?? "");
      if (password.length < 10) {
        return NextResponse.json(
          { error: "პაროლი მინიმუმ 10 სიმბოლო უნდა იყოს." }, { status: 400 },
        );
      }
      const result = await setStaffPassword(id, password, gate.by);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "უცნობი მოქმედება." }, { status: 400 });
  } catch (err) {
    const raw = err instanceof AdminDbError ? err.message : "";
    const key = Object.keys(MESSAGES).find((k) => raw.includes(k));
    if (key) return NextResponse.json({ error: MESSAGES[key] }, { status: 400 });
    if (raw.includes("SUPABASE_SERVICE_ROLE_KEY") || raw.includes("ბაზასთან კავშირი")) {
      return NextResponse.json({ error: raw }, { status: 503 });
    }
    return NextResponse.json({ error: "ვერ შესრულდა." }, { status: 503 });
  }
}
