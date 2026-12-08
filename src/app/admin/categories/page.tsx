import { NoPermission } from "@/components/admin/screen";
import { can } from "@/lib/admin-roles";
import { read } from "@/lib/admin-read";
import { ReadFailure } from "@/components/admin/ReadFailure";
import { identity } from "@/lib/staff-admin";
import { listCategories } from "@/lib/categories-admin";
import { CategoryManager } from "@/components/admin/CategoryManager";

export const dynamic = "force-dynamic";

/**
 * The category tree (owner's request, 2026-11-12).
 *
 * This is the one admin screen whose edits are visible to every visitor
 * immediately: since 0031 the shop's menu, its /products routes, its
 * breadcrumbs and its sitemap are all built from these rows. The page says so
 * at the top, because an owner who does not know that will find out by
 * renaming something.
 */
export default async function AdminCategories({
  searchParams,
}: {
  searchParams: Promise<{
    moved?: string; removed?: string; unslugged?: string; extras?: string;
  }>;
}) {
  const who = await identity();
  if (!can(who.role, "catalogue.edit")) return <NoPermission />;

  const { value: rows, error } = await read(listCategories(), []);
  /**
   * How many products travelled with the last move (owner's request,
   * 2026-11-14).
   *
   * It arrives in the URL because the manager reloads the page after a save —
   * a move can rewrite 600 products, and „it saved" is not enough feedback
   * for that. Read as a number and printed, never echoed as text.
   */
  const { moved, removed, unslugged, extras } = await searchParams;
  const travelled = Number(moved) > 0 ? Math.floor(Number(moved)) : 0;
  /**
   * The same report, for a deletion (0040). Numbers and a flag only: nothing
   * from the URL is printed as text, so a crafted link cannot put words on
   * this screen.
   */
  const deleted = removed === "1";
  const num = (v: unknown) => (Number(v) > 0 ? Math.floor(Number(v)) : 0);
  const dropped = num(unslugged);
  const unlinked = num(extras);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold">კატეგორიები</h1>
        <p className="mt-1 text-[13px] font-light leading-5 text-black/60">
          აქ შეცვლილი სახელი მაშინვე ჩანს საიტის მენიუში, გვერდის სათაურში და
          ნავიგაციაში. ახალი კატეგორია მენიუში თავისით ემატება.
        </p>
      </div>

      {error && <ReadFailure what="კატეგორიები" error={error} />}

      {deleted && (
        <p className="border border-[#cfe0f5] bg-[#eff5fd] px-4 py-3 text-[12px] font-light leading-5 text-[#13406e]">
          კატეგორია წაშლილია.{" "}
          {travelled > 0 && (
            <>
              <strong className="font-medium">{travelled}</strong> პროდუქტი გადავიდა
              კატეგორიაში „სხვა“ — არც ერთი არ დაკარგულა.{" "}
            </>
          )}
          {dropped > 0 && (
            <>
              <strong className="font-medium">{dropped}</strong> პროდუქტს მოეხსნა ეს
              ქვეკატეგორია და თავის კატეგორიაში დარჩა.{" "}
            </>
          )}
          {unlinked > 0 && (
            <>
              <strong className="font-medium">{unlinked}</strong> დამატებითი წევრობა
              მოიხსნა.{" "}
            </>
          )}
          {travelled === 0 && dropped === 0 && unlinked === 0 && "პროდუქტები შიგნით არ იყო."}
        </p>
      )}

      {!deleted && travelled > 0 && (
        <p className="border border-[#cfe0f5] bg-[#eff5fd] px-4 py-3 text-[12px] font-light leading-5 text-[#13406e]">
          კატეგორია გადატანილია და მასთან ერთად <strong className="font-medium">{travelled}</strong>{" "}
          პროდუქტი გადაინაცვლა, რომ საიტზე იმავე ადგილას დარჩეს. ეს პროდუქტები
          ახლა ხელით გადატანილად ითვლება — იმპორტი მათ ვერ შეცვლის.
        </p>
      )}

      {/* An empty tree is not „no categories": it is almost always a read that
          did not work, and `ReadFailure` above has already said so. Drawing
          the create form over an empty list would invite a duplicate of a
          category that is sitting right there. */}
      {!error && rows.length === 0 ? (
        <p className="border border-line bg-surface px-4 py-6 text-center text-[13px] font-light text-black/60">
          კატეგორია ვერ წაიკითხა.
        </p>
      ) : (
        <CategoryManager rows={rows} />
      )}
    </div>
  );
}
