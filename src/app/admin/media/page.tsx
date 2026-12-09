import { NoPermission } from "@/components/admin/screen";
import { TemplateDownload } from "@/components/admin/TemplateDownload";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { MEDIA_SLOTS } from "@/lib/media";
import { groupMediaPairs } from "@/lib/admin-content-ui";
import { AdminPageHeader, AdminStats, AdminCard, AdminAlert } from "@/components/admin/ui/primitives";
import { AdminTabs } from "@/components/admin/ui/interactive";
import { BLOB_CONFIGURED, readMediaOverridesState } from "@/lib/store/media-store";
import { MediaRow } from "@/components/admin/MediaRow";
import { ProductPhotoImport } from "@/components/admin/ProductPhotoImport";

export const dynamic = "force-dynamic";

/**
 * The photographs on the site that are not product photos (§ admin).
 *
 * Every one of these was a URL written into `src/data` — 64 of them — so
 * changing a banner meant a developer and a deploy. Each now has a key, keeps
 * its original as the default, and can be replaced here.
 *
 * The overrides are already installed by the root layout before this renders,
 * so what `mediaState()` lists is exactly what the site is drawing.
 */
export default async function AdminMedia() {
  // §31.17 — the page checks its own permission
  const who = await identity();
  if (!can(who.role, "settings.write")) return <NoPermission />;

  // Render from the same explicit read used for the warning, not process-global state.
  const store=await readMediaOverridesState();
  const slots=MEDIA_SLOTS.map(s=>({...s,url:store.ok?(store.overrides[s.key]??s.defaultUrl):s.defaultUrl,replaced:store.ok&&Boolean(store.overrides[s.key])}));
  const replaced=slots.filter(s=>s.replaced).length;
  const grouped=new Map<string,typeof slots>();
  for(const s of slots) grouped.set(s.group,[...(grouped.get(s.group)??[]),s]);
  const canUpload=BLOB_CONFIGURED&&store.ok;
  return <div className="ad-page">
    <AdminPageHeader title="საიტის ფოტოები" description="სლაიდერების, ბანერებისა და პროდუქტების ფოტოების მართვა."/>
    <AdminStats items={[
      {label:"საიტის ფოტოები",value:slots.length},
      {label:"შეცვლილი",value:store.ok?replaced:"—"},
      {label:"საწყისი",value:store.ok?slots.length-replaced:"—"},
    ]}/>
    <AdminCard><AdminTabs tabs={[
      {id:"banners",label:"ბანერები და სლაიდერები",content:<div className="grid gap-4">
        {!store.ok&&<AdminAlert tone="danger">საცავი ვერ წაიკითხა — ნაჩვენებია საწყისი ფოტოები. ცვლილებები დროებით შეზღუდულია. {store.error}</AdminAlert>}
        {!BLOB_CONFIGURED&&<AdminAlert tone="warning">ატვირთვა არ არის კონფიგურირებული. დაამატეთ BLOB_READ_WRITE_TOKEN Vercel-ში.</AdminAlert>}
        <AdminAlert>დიდი ეკრანისა და ტელეფონის ფოტოები დამოუკიდებლად იცვლება. საწყისი ფოტო არ იშლება.</AdminAlert>
        <div className="ad-media-navigation">
          <AdminTabs label="ფოტოების კატეგორიები" tabs={[...grouped.entries()].map(([group,rows])=>({
            id:group,
            label:group,
            content:<div className="grid gap-3">
              <div className="ad-toolbar">
                <h2 className="ad-card-title">{group}</h2>
                <span className="ad-hint">{rows.length} ფოტო{store.ok?` · ${rows.filter(r=>r.replaced).length} შეცვლილი`:""}</span>
              </div>
              <div className="ad-media-groups">{groupMediaPairs(rows).map(pair=><ul key={pair[0].key} className={`ad-media-pair${pair.length===1?" ad-media-single":""}`}>{pair.map(s=><MediaRow key={s.key} slotKey={s.key} label={s.label} where={s.where} url={s.url} defaultUrl={s.defaultUrl} replaced={s.replaced} stateKnown={store.ok} disabled={!canUpload}/>)}</ul>)}</div>
            </div>,
          }))}/>
        </div>
      </div>},
      ...(can(who.role,"catalogue.edit")?[{id:"product-photos",label:"პროდუქტების ფოტოები",content:<div className="grid gap-4"><TemplateDownload kind="photos" modern/><ProductPhotoImport/></div>}]:[]),
    ]}/></AdminCard>
  </div>;
}
