import { ADMIN_DB_READY } from "@/lib/admin-db";
import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { read, firstError } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { listPromotions, listSettings, promotionHistory } from "@/lib/promotions-admin";
import { PromotionManager } from "@/components/admin/PromotionManager";
import { AdminPageHeader, AdminCard, AdminStats, AdminTable, AdminEmpty } from "@/components/admin/ui/primitives";
import { AdminTabs } from "@/components/admin/ui/interactive";
import { campaignState } from "@/lib/admin-content-ui";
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

  const now=Date.now();
  const canEdit=can(who.role,"promotions.write");
  const count=(state:ReturnType<typeof campaignState>)=>promotionsRead.error?"—":promotions.filter(p=>campaignState(p,now)===state).length;
  return <div className="ad-page">
    <AdminPageHeader title="კამპანიები" description="კამპანიის ტექსტი, ფასდაკლება, მოქმედების პერიოდი და საიტის პარამეტრები."/>
    {failure&&<ReadFailure what="კამპანიები და პარამეტრები" error={failure}/>}
    <AdminStats items={[
      {label:"სულ კამპანია",value:promotionsRead.error?"—":promotions.length},
      {label:"ჩართული",value:count("enabled"),icon:"check"},
      {label:"დაგეგმილი",value:count("scheduled")},
      {label:"გამორთული / დასრულებული",value:promotionsRead.error?"—":promotions.filter(p=>["disabled","ended"].includes(campaignState(p,now))).length},
    ]}/>
    <AdminCard><AdminTabs tabs={[
      {id:"campaigns",label:"კამპანიები",content:promotionsRead.error?<ReadFailure what="კამპანიები" error={promotionsRead.error}/>:<PromotionManager promotions={promotions.map(p=>({...p,placements:p.placements??[]}))} canEdit={canEdit} now={now}/>},
      {id:"settings",label:"საიტის პარამეტრები",content:settingsRead.error?<ReadFailure what="პარამეტრები" error={settingsRead.error}/>:<div className="grid gap-3">{settings.length===0?<AdminEmpty title="პარამეტრები არ არის"/>:<ul className="grid gap-3">{settings.map(s=><SettingRow key={s.key} settingKey={s.key} value={s.value} note={s.note} modern readOnly={!canEdit}/>)}</ul>}<p className="ad-hint">მიწოდების ზღვარს კალათა, გაფორმება და შეკვეთის ჯამი ერთი და იმავე ჩანაწერიდან კითხულობენ.</p></div>},
      {id:"history",label:"ცვლილებების ისტორია",content:historyRead.error?<ReadFailure what="ცვლილებების ისტორია" error={historyRead.error}/>:history.length===0?<AdminEmpty title="ცვლილებები ჯერ არ არის"/>:<AdminTable label="ცვლილებების ისტორია" className="min-w-[760px]"><thead><tr><th>თარიღი</th><th>ჩანაწერი / ველი</th><th>წინა მნიშვნელობა</th><th>ახალი მნიშვნელობა</th><th>მომხმარებელი</th></tr></thead><tbody>{history.map((h,i)=><tr key={i}><td>{new Date(h.changed_at).toLocaleString("ka-GE")}</td><td>{h.field??"—"}<div className="ad-hint break-all">{h.entity_id}</div></td><td className="max-w-64 break-words">{h.old_value??"—"}</td><td className="max-w-64 break-words">{h.new_value??"—"}</td><td>{h.changed_by??"—"}</td></tr>)}</tbody></AdminTable>},
    ]}/></AdminCard>
  </div>;
}
