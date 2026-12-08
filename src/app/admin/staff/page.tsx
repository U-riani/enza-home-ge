import { ADMIN_DB_READY } from "@/lib/admin-db";
import { can } from "@/lib/admin-roles";
import { identity, listStaff, staffEnforced } from "@/lib/staff-admin";
import { read, firstError } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { NotConfigured, ScreenHead } from "@/components/admin/screen";
import { StaffPanel, type StaffView } from "@/components/admin/StaffPanel";

export const dynamic = "force-dynamic";

/**
 * Admin users, roles and permissions (§31.17).
 *
 * The screen guards itself rather than relying on the navigation hiding it:
 * a link that is not rendered is still a URL, and this one hands out
 * permissions.
 */
export default async function AdminStaff() {
  if (!ADMIN_DB_READY) return <NotConfigured />;

  const who = await identity();
  if (!can(who.role, "staff.manage")) {
    return (
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">ამ გვერდის უფლება არ გაქვთ.</p>
        <p className="mt-2 text-black/70">
          თანამშრომლებს და უფლებებს მხოლოდ მფლობელი მართავს.
        </p>
      </div>
    );
  }

  const [staffRead, enforced] = await Promise.all([
    read(listStaff(), []),
    staffEnforced(),
  ]);
  const staff = staffRead.value;
  const failure = staffRead.error;

  return (
    <div className="space-y-6">
      {failure && <ReadFailure what="ანგარიშები" error={failure} />}

      <ScreenHead
        title="თანამშრომლები და უფლებები"
        lead="ადმინ-პანელის ანგარიშები. HTTP Basic პაროლი პერიმეტრია და უცვლელი რჩება —
              ანგარიში განსაზღვრავს, ვინ არის ცვლილების ავტორი ისტორიაში და რა მოდულები
              არსებობს ამ ადამიანისთვის."
      />

      <StaffPanel
        staff={staff as StaffView[]}
        meEmail={who.mode === "staff" ? who.by : null}
        enforced={enforced}
      />

      <div className="border border-line bg-surface p-4 text-[12px] font-light leading-6">
        <p className="font-medium text-black">თუ ვერავინ შემოდის</p>
        <p className="mt-1 text-black/70">
          Supabase-ის SQL რედაქტორში გაუშვით{" "}
          <code className="bg-white px-1">update public.staff set is_active = false;</code> —
          პანელი დაბრუნდება საერთო-პაროლის რეჟიმში და პირველი ანგარიშის შექმნა თავიდან
          შესაძლებელი გახდება. პაროლის შეცვლა იმავე ადგილიდან, Authentication → Users-შიც
          შეიძლება.
        </p>
      </div>
    </div>
  );
}
