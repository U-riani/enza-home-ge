import { NoPermission } from "@/components/admin/screen";
import { TemplateDownload } from "@/components/admin/TemplateDownload";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { mediaState } from "@/lib/media";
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

  const slots = mediaState();
  const replaced = slots.filter((s) => s.replaced).length;
  /**
   * The rows in the registry's own order, under their headings. A Map keeps
   * that order — the sliders first, because they are the first thing a
   * visitor sees and the ones that were missing from this screen until the
   * owner asked for them.
   */
  const grouped = new Map<string, typeof slots>();
  for (const slot of slots) {
    grouped.set(slot.group, [...(grouped.get(slot.group) ?? []), slot]);
  }
  const groups = [...grouped.entries()];
  // "nothing replaced yet" and "your storage is unreachable" look identical on
  // this screen unless the difference is asked for and printed
  const store = await readMediaOverridesState();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold">საიტის ფოტოები</h1>
        <p className="mt-1 max-w-3xl text-[13px] font-light leading-6 text-black/60">
          მთავარი გვერდის სლაიდერები და სარედაქციო ბანერები. თითო სლაიდი ორი
          ფაილია — დიდი ეკრანისა და ტელეფონის — და ორივე ცალკე იცვლება: მხოლოდ
          ერთის შეცვლა ტელეფონზე ძველ ფოტოს დატოვებს. ახალი ფაილის ატვირთვა
          საწყისს არ შლის — „საწყისის დაბრუნება" ყოველთვის მუშაობს.
        </p>
      </div>

      {!store.ok && (
        <div className="border border-sale bg-[#fdf1f1] p-4 text-[13px] font-light leading-6">
          <p className="font-medium text-sale">საცავი ვერ წაიკითხა.</p>
          <p className="mt-1 text-black/70">
            ქვემოთ ჩამონათვალი საწყის ფოტოებს აჩვენებს, მაგრამ ეს იმას არ ნიშნავს,
            რომ ჩანაცვლება არ მომხდარა — საცავმა პასუხი ვერ გასცა:
            <code className="ml-1 bg-white px-1">{store.error}</code>
          </p>
        </div>
      )}

      {!BLOB_CONFIGURED && (
        <div className="border border-sale bg-[#fdf1f1] p-4 text-[13px] font-light leading-6">
          <p className="font-medium text-sale">ატვირთვა არ არის კონფიგურირებული.</p>
          <p className="mt-1 text-black/70">
            დაამატეთ <code className="bg-white px-1">BLOB_READ_WRITE_TOKEN</code> Vercel-ში.
            მანამდე გვერდი საწყის ფოტოებს აჩვენებს.
          </p>
        </div>
      )}

      {/* Owner's request, 2026-11-14: bulk product photographs, above the
          banners and sharing nothing with them. The banner slots below are
          untouched — they are editorial keys with a default to fall back to,
          while these write `products.admin_image_url` on a product. */}
      <TemplateDownload kind="photos" />
      <ProductPhotoImport />

      <div>
        <h2 className="text-[15px] font-semibold">ბანერები და სარედაქციო ფოტოები</h2>
        <p className="mt-1 text-[12px] font-light text-black/55">
          {slots.length} ფოტო · {replaced} შეცვლილი
        </p>
      </div>

      {/* Grouped since the sliders were added (owner's request, 2026-11-14):
          57 rows in one flat list is a list nobody can find anything in. The
          rows themselves and their upload are unchanged. */}
      {groups.map(([group, rows]) => (
        <div key={group}>
          <p className="mb-1 text-[12px] font-medium">
            {group}{" "}
            <span className="font-light text-black/55">
              ({rows.length}
              {rows.filter((r) => r.replaced).length > 0
                && ` · ${rows.filter((r) => r.replaced).length} შეცვლილი`})
            </span>
          </p>
          <ul className="divide-y divide-line border border-line">
            {rows.map((s) => (
              <MediaRow
                key={s.key}
                slotKey={s.key}
                label={s.label}
                where={s.where}
                url={s.url}
                replaced={s.replaced}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
