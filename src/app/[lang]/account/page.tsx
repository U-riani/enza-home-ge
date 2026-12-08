import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { supabaseServer, currentUser } from "@/lib/auth/server";
import { AuthForms } from "@/components/account/AuthForms";
import { AccountPanel } from "@/components/account/AccountPanel";
import { OrderHistory } from "@/components/account/OrderHistory";
import { customerOrders, type CustomerOrder } from "@/lib/orders-customer";
import { NewPassword } from "@/components/account/NewPassword";
import { SMS_CONFIGURED } from "@/lib/sms";

export async function generateMetadata(): Promise<Metadata> {
  const t = await serverT();
  return {
    title: t("ჩემი ანგარიში"),
    robots: { index: false, follow: false },
  };
}

/** The session lives in cookies, so this page is rendered per request. */
export const dynamic = "force-dynamic";

type Profile = {
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  phone_verified_at: string | null;
};

/**
 * What the customer is told after clicking a link in an email.
 *
 * `/auth/callback` reduces every outcome to one of these, because the raw
 * Supabase text is English and, in the commonest case, describes browser
 * storage rather than anything the customer did or needs to do.
 */
const NOTICES: Record<string, { text: string; tone: "good" | "warn" }> = {
  welcome: {
    text: "მისამართი დადასტურებულია — კეთილი იყოს თქვენი მობრძანება.",
    tone: "good",
  },
  confirmed: {
    text: "მისამართი დადასტურებულია. ამ ბრაუზერში სესია ვერ გაიხსნა (წერილი სხვა მოწყობილობაზე გახსენით) — უბრალოდ შედით პაროლით.",
    tone: "good",
  },
  set_password: {
    text: "ბმული დადასტურდა — აირჩიეთ ახალი პაროლი.",
    tone: "good",
  },
  reset_elsewhere: {
    text: "პაროლის აღდგენის ბმული იმავე ბრაუზერში უნდა გაიხსნას, სადაც მოთხოვნა გააკეთეთ. გახსენით იქ, ან მოითხოვეთ ახალი ბმული.",
    tone: "warn",
  },
  error: {
    text: "ბმული არასწორია, ვადაგასულია ან უკვე გამოყენებულია — მოითხოვეთ ახალი.",
    tone: "warn",
  },
};

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await serverT();
  const params = await searchParams;
  const notice = ["welcome", "confirmed", "set_password", "reset_elsewhere", "error"]
    .filter((key) => params[key])
    .map((key) => NOTICES[key])[0] ?? null;
  const setPassword = Boolean(params.set_password);

  const user = await currentUser();

  let profile: Profile | null = null;
  /** null means the list could not be read — not "no orders". */
  let orders: CustomerOrder[] | null = null;
  if (user) {
    const supabase = await supabaseServer();
    const { data } = await supabase
      .from("customers")
      .select("first_name,last_name,phone,phone_verified_at")
      .eq("id", user.id)
      .maybeSingle();
    profile = (data as Profile | null) ?? null;
    // §35, §36: read with this person's own session, so the database's own
    // policy decides what they may see
    orders = await customerOrders();
  }

  return (
    <section className="eh-container pb-16">
      <Breadcrumb trail={[{ label: t("ჩემი ანგარიში") }]} />

      {notice && (
        <p
          className={`mb-5 border px-4 py-3 text-[13px] font-light leading-6 ${
            notice.tone === "good"
              ? "border-[#cfe0f5] bg-[#eff5fd] text-[#13406e]"
              : "border-[#e8c98a] bg-[#fdf6e6] text-[#7a5a12]"
          }`}
        >
          {t(notice.text)}
        </p>
      )}

      {user ? (
        <>
        <AccountPanel
          email={user.email ?? ""}
          firstName={profile?.first_name ?? ""}
          lastName={profile?.last_name ?? ""}
          phone={profile?.phone ?? ""}
          phoneVerifiedAt={profile?.phone_verified_at ?? null}
          smsAvailable={SMS_CONFIGURED}
        />
        <NewPassword highlight={setPassword} />
        <OrderHistory orders={orders} />
        </>
      ) : (
        <AuthForms smsAvailable={SMS_CONFIGURED} />
      )}
    </section>
  );
}
