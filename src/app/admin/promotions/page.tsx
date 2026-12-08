import { ADMIN_DB_READY } from "@/lib/admin-db";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { read, firstError } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { listPromotions, listSettings, promotionHistory } from "@/lib/promotions-admin";
import { PromotionEditor } from "@/components/admin/PromotionEditor";
import { SettingRow } from "@/components/admin/SettingRow";

export const dynamic = "force-dynamic";

/** Campaigns and site settings (§6, §46). */
export default async function AdminPromotions() {
  // §31.17 — the page checks its own permission; the hidden menu entry is only a courtesy
  const who = await identity();
  if (!can(who.role, "promotions.view")) return <NoPermission />;

  if (!ADMIN_DB_READY) {
    return (
      <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
        <p className="font-medium text-black">წაკითხვა არ არის კონფიგურირებული.</p>
        <p className="mt-2 text-black/70">
          დაამატეთ <code className="bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> Vercel-ში.
        </p>
      </div>
    );
  }

  const [promotionsRead, settingsRead, historyRead] = await Promise.all([
    read(listPromotions(), []),
    read(listSettings(), []),
    read(promotionHistory(), []),
  ]);
  const promotions = promotionsRead.value;
  const settings = settingsRead.value;
  const history = historyRead.value;
  // one banner for three reads: the screen is unusable if any of them failed
  const failure = firstError(promotionsRead, settingsRead, historyRead);

  return (
    <div className="space-y-8">
      {failure && <ReadFailure what="კამპანიები" error={failure} />}

      <div>

        <h1 className="text-[20px] font-semibold">კამპანიები და პარამეტრები</h1>
        <p className="mt-1 text-[13px] font-light text-black/60">
          კამპანიის ტექსტი და ციფრი საიტზე აღარ წერია — აქედან იმართება. ცვლილება
          საიტზე 5 წუთში აისახება.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-[14px] font-semibold">აქტიური და დაგეგმილი კამპანიები</h2>
        {promotions.map((p) => (
          <PromotionEditor
            key={p.id}
            promotion={{
              id: p.id,
              code: p.code,
              title_ka: p.title_ka,
              body_ka: p.body_ka,
              discount_percent: p.discount_percent,
              discount_amount: p.discount_amount,
              is_active: p.is_active,
              starts_at: p.starts_at,
              ends_at: p.ends_at,
              placements: p.placements ?? [],
            }}
          />
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-[14px] font-semibold">ახალი კამპანია</h2>
        <PromotionEditor />
      </section>

      <section>
        <h2 className="mb-3 text-[14px] font-semibold">საიტის პარამეტრები</h2>
        <ul className="divide-y divide-line border border-line">
          {settings.map((s) => (
            <SettingRow key={s.key} settingKey={s.key} value={s.value} note={s.note} />
          ))}
        </ul>
        <p className="mt-2 text-[11px] font-light leading-4 text-black/55">
          მიწოდების ზღვარს კალათა, გაფორმება და შეკვეთის ჯამი ერთი და იმავე
          ჩანაწერიდან კითხულობენ.
        </p>
      </section>

      {history.length > 0 && (
        <section>
          <h2 className="mb-3 text-[14px] font-semibold">ცვლილებების ისტორია</h2>
          <ul className="divide-y divide-line border border-line text-[12px]">
            {history.map((h, i) => (
              <li key={i} className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-2">
                <span className="text-black/55">{new Date(h.changed_at).toLocaleString("ka-GE")}</span>
                <span className="font-medium">{h.field}</span>
                <span className="font-light text-black/70">
                  {h.old_value ?? "—"} → {h.new_value ?? "—"}
                </span>
                <span className="ml-auto text-black/55">{h.changed_by}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
