import { NoPermission } from "@/components/admin/screen";
import { TemplateDownload } from "@/components/admin/TemplateDownload";
import { can } from "@/lib/admin-roles";
import { identity } from "@/lib/staff-admin";
import { ADMIN_DB_READY } from "@/lib/admin-db";
import { BulkImport } from "@/components/admin/BulkImport";

export const dynamic = "force-dynamic";

/**
 * სრული იმპორტი — one file for products, prices and photographs (owner's
 * request, 2026-11-15).
 *
 * A new screen rather than a fourth tab on an existing one: the product
 * master, the price list and the photo import each keep their own file shape,
 * their own validation and their own history, and none of them is touched by
 * this. What this adds is the seasonal update that would otherwise be three
 * uploads — and the preview that names every change before one is written.
 */
export default async function AdminBulk() {
  const who = await identity();
  if (!can(who.role, "catalogue.edit")) return <NoPermission />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold">სრული იმპორტი</h1>
        <p className="mt-1 max-w-3xl text-[13px] font-light leading-6 text-black/60">
          ერთი Excel ფაილით განაახლეთ პროდუქტის ტექსტები, ფასები და ფოტოები.
          ჯერ ნახავთ ზუსტად რა შეიცვლება — და მხოლოდ შემდეგ ინახება.
        </p>
      </div>

      {!ADMIN_DB_READY ? (
        <div className="border border-line bg-surface p-5 text-[13px] font-light leading-6">
          <p className="font-medium text-black">წაკითხვა არ არის კონფიგურირებული.</p>
          <p className="mt-2 text-black/70">
            დაამატეთ <code className="bg-white px-1">SUPABASE_SERVICE_ROLE_KEY</code> Vercel-ში.
          </p>
        </div>
      ) : (
        <>
          <section className="border border-line bg-surface p-4">
            <p className="text-[12px] font-medium">ფაილის აგება</p>
            <ul className="mt-2 space-y-1 text-[11px] font-light leading-5 text-black/70">
              <li>
                · პირველ სტრიქონში სათაურები. საჭიროა <strong className="font-medium">SKU</strong>{" "}
                (ან დასახელება) და სულ მცირე ერთი შესაცვლელი სვეტი.
              </li>
              <li>
                · შესაძლო სვეტები: ფასი · ძველი ფასი · ფოტო · დასახელება · აღწერა ·
                ქვესათაური · ბრენდი · მასალა · ფერი · ზომა · ბეჯი · SEO სათაური · SEO აღწერა.
              </li>
              <li>
                · <strong className="font-medium">ცარიელი უჯრა არაფერს ცვლის.</strong> თუ სვეტი
                ფაილში არ არის, ის ველი ხელუხლებელი რჩება.
              </li>
              <li>
                · SKU სჯობს დასახელებას: ერთი სახელით რამდენიმე პროდუქტი რომ იყოს,
                ასეთი სტრიქონი არ შესრულდება.
              </li>
              <li>
                · ფოტოს მისამართი პირდაპირ ფოტოს უნდა აბრუნებდეს — Google Drive-ის
                გაზიარების ბმული არ გამოდგება და ცალკე აღინიშნება.
              </li>
            </ul>
          </section>

          <TemplateDownload kind="bulk" />

          <BulkImport />
        </>
      )}
    </div>
  );
}
