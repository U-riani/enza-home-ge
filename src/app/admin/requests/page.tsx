import { ExportButton } from "@/components/admin/ExportButton";
import { countRequests, listRequests, REQUESTS_READABLE, STATUS_LABEL } from "@/lib/requests";
import {
  REQUESTS_PER_PAGE, requestFilterFromParams, requestFilterToParams,
} from "@/lib/requests-query";
import { RequestsToolbar } from "@/components/admin/RequestsToolbar";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { NOTIFICATIONS_CONFIGURED } from "@/lib/notify";
import { RequestRow } from "@/components/admin/RequestRow";

export const dynamic = "force-dynamic";

/**
 * Customer callback requests.
 *
 * This is the screen that did not exist while the storefront was quietly
 * dropping every request into the visitor's own browser.
 */
export default async function AdminRequests({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  /**
   * §31.17 — the page checks its own permission.
   *
   * It did not, and this screen holds customers' names and phone numbers: the
   * Basic password was the only thing in front of it, so any staff account —
   * a VIEWER, once accounts are switched on — could read every lead.
   */
  const who = await identity();
  if (!can(who.role, "requests.view")) return <NoPermission />;

  // the filter is read from the URL, so a search can be reloaded and shared
  const filter = requestFilterFromParams(
    new URLSearchParams(
      Object.entries(await searchParams).flatMap(([k, v]) =>
        typeof v === "string" ? [[k, v] as [string, string]] : [],
      ),
    ),
  );
  const [read, total] = await Promise.all([
    listRequests(filter),
    countRequests(filter),
  ]);
  const requests = read.ok ? read.requests : [];
  const pages = total === null ? 1 : Math.max(1, Math.ceil(total / REQUESTS_PER_PAGE));

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-[20px] font-semibold">შეკვეთის მოთხოვნები</h1>
          <ExportButton table="requests" />
        </div>
        <p className="mt-1 text-[13px] font-light text-black/60">
          საიტიდან გამოგზავნილი მოთხოვნები — პროდუქტის გვერდიდან და კალათიდან.
          ყველაზე ახალი ზემოთ.
        </p>
        <p className="mt-2 text-[12px] font-light text-black/55">
          {NOTIFICATIONS_CONFIGURED
            ? "ელფოსტის შეტყობინება ჩართულია — ახალ მოთხოვნაზე წერილი იგზავნება."
            : "ელფოსტის შეტყობინება გამორთულია (RESEND_API_KEY / NOTIFY_EMAIL_TO არ არის მითითებული) — მოთხოვნები მხოლოდ ამ გვერდზე ჩანს."}
        </p>
      </div>

      {!read.ok && read.reason === "failed" ? (
        /* the key is there and the read still failed — the reason is the only
           thing worth printing, and „not configured" would be a lie */
        <div className="border border-sale bg-[#fdf1f1] p-5 text-[13px] font-light leading-6">
          <p className="font-medium text-sale">მოთხოვნები ვერ წაიკითხა.</p>
          <p className="mt-2 text-black/70">
            გასაღები დაყენებულია, მაგრამ ბაზამ პასუხი ვერ გასცა:{" "}
            <code className="bg-white px-1">{read.error}</code>
          </p>
        </div>
      ) : !read.ok ? (
        <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
          <p className="font-medium text-black">წაკითხვა არ არის კონფიგურირებული.</p>
          <p className="mt-2 text-black/70">
            მოთხოვნები ბაზაში ინახება, მაგრამ მათ სანახავად საჭიროა სერვერული გასაღები.
            დაამატეთ <code className="bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> Vercel-ის
            Environment Variables-ში (Supabase → Project Settings → API → service_role).
            ეს გასაღები მხოლოდ სერვერზე გამოიყენება და არასდროს ხვდება ბრაუზერში.
          </p>
        </div>
      ) : (
        <>
          <RequestsToolbar total={total} shown={requests.length} />

          {requests.length === 0 ? (
            <div className="border border-line py-16 text-center text-[13px] font-light text-black/55">
              {filter.q || filter.status !== "ALL" || filter.openOnly
                ? "ამ პირობებით მოთხოვნა ვერ მოიძებნა."
                : "ჯერ არცერთი მოთხოვნა არ მიგვიღია."}
            </div>
          ) : (
          <>
          {requests.some((r) => r.status === "NEW") && (
            <p className="text-[12px] font-light text-black/60">
              ამ გვერდზე ახალი:{" "}
              <strong className="font-medium text-sale">
                {requests.filter((r) => r.status === "NEW").length}
              </strong>
            </p>
          )}

          <div className="overflow-x-auto border border-line">
            <table className="w-full min-w-[920px] text-left text-[12px]">
              <thead className="bg-surface text-[11px] uppercase tracking-[0.04em]">
                <tr>
                  <th className="px-3 py-2 font-semibold">მოთხოვნა</th>
                  <th className="px-3 py-2 font-semibold">კლიენტი</th>
                  <th className="px-3 py-2 font-semibold">პროდუქტები</th>
                  <th className="px-3 py-2 font-semibold">ჯამი</th>
                  <th className="px-3 py-2 font-semibold">სტატუსი</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {requests.map((r) => (
                  <RequestRow key={r.id} request={r} />
                ))}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <nav className="flex flex-wrap items-center gap-2 pt-1 text-[12px]">
              {filter.page > 1 && (
                <a
                  href={`/admin/requests${requestFilterToParams({ ...filter, page: filter.page - 1 })}`}
                  className="border border-line-strong px-3 py-1 font-light"
                >
                  ← წინა
                </a>
              )}
              <span className="font-light text-black/60">
                გვერდი {filter.page} / {pages}
              </span>
              {filter.page < pages && (
                <a
                  href={`/admin/requests${requestFilterToParams({ ...filter, page: filter.page + 1 })}`}
                  className="border border-line-strong px-3 py-1 font-light"
                >
                  შემდეგი →
                </a>
              )}
            </nav>
          )}

          <p className="text-[11px] font-light text-black/55">
            სტატუსები: {Object.values(STATUS_LABEL).join(" · ")}
          </p>
          </>
          )}
        </>
      )}

      {!REQUESTS_READABLE && (
        <p className="text-[11px] font-light text-black/55">
          შენიშვნა: მოთხოვნების მიღება მუშაობს გასაღების გარეშეც — ის მხოლოდ ჩვენებას სჭირდება.
        </p>
      )}
    </div>
  );
}
