import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { refreshStorefront } from "@/lib/revalidate";
import { requirePermission } from "@/lib/staff-admin";
import { ADMIN_CATALOGUE_TAG, AdminDbError } from "@/lib/admin-db";
import {
  createCategory, deleteCategory, listCategories, moveCategory, renameCategory,
  setCategoryActive, setCategoryEnglish, setCategoryOrder, type Outcome,
} from "@/lib/categories-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The categories themselves (owner's request, 2026-11-12).
 *
 * 🔴 EVERY ANSWER HERE CHANGES THE PUBLIC SITE. Since 0031 the menu, the
 * routes, the breadcrumbs and the sitemap are all built from
 * `product_categories`, so a category renamed in this request is renamed on
 * every page of the shop — which is the point, and is also why the cache is
 * cleared below. Without that the owner would rename a category, reload the
 * site, see the old name for up to an hour and reasonably conclude it had not
 * saved.
 *
 * Each action names itself rather than being inferred: „create" and „rename"
 * differ by one field, and a request whose intent has to be guessed is a
 * request that can do the wrong thing when a field is missing.
 */
export async function POST(req: Request) {
  const gate = await requirePermission("catalogue.edit");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const by = gate.by;
  const id = String(body.id ?? "");
  const action = String(body.action ?? "");

  /**
   * The row is re-read from the database for every action that names one.
   *
   * The screen's copy may be minutes old, and the slug and the previous label
   * both go into the audit trail — recording what the browser believed rather
   * than what was actually there would make the history quietly wrong.
   */
  let rows: Awaited<ReturnType<typeof listCategories>> = [];
  try {
    rows = await listCategories();
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof AdminDbError ? err.message : "ვერ წაიკითხა." },
      { status: 503 },
    );
  }
  const row = rows.find((c) => c.id === id);
  if (id && !row) {
    return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა." }, { status: 404 });
  }

  let result: Outcome;
  try {
    switch (action) {
      case "create": {
        const parentId = String(body.parentId ?? "") || null;
        if (parentId) {
          const parent = rows.find((c) => c.id === parentId);
          if (!parent) {
            return NextResponse.json({ error: "მშობელი ვერ მოიძებნა." }, { status: 400 });
          }
          if (parent.parent_id !== null) {
            // the tree is two levels deep everywhere else — the routes, the
            // menus and the breadcrumbs all assume it, so a third level would
            // be a category nothing on the site could draw
            return NextResponse.json(
              { error: "კატეგორიის ხე ორდონიანია — ქვეკატეგორიაში ჩადგმა არ შეიძლება." },
              { status: 400 },
            );
          }
        }
        result = await createCategory(
          parentId,
          String(body.slug ?? "").trim().toLowerCase(),
          String(body.label ?? ""),
          by,
        );
        break;
      }
      /**
       * Moving one (owner's request, 2026-11-14).
       *
       * The validation is NOT repeated here. `move_category` (0033) refuses a
       * third level, a category that would become its own parent, one that
       * still has children and a slug already taken at the destination — and
       * it refuses them inside the transaction that moves the products, which
       * is the only place a check cannot be raced. Repeating a weaker copy of
       * those rules in the route would just be a second answer to the same
       * question.
       */
      case "move": {
        if (!row) return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა." }, { status: 404 });
        const parentId = String(body.parentId ?? "") || null;
        const moved = await moveCategory(row.id, parentId, by);
        if (!moved.ok) return NextResponse.json({ error: moved.error }, { status: 400 });
        refreshStorefront();
        revalidateTag(ADMIN_CATALOGUE_TAG, { expire: 0 });
        // the count is the half the screen cannot work out for itself: how
        // many products travelled with the category
        return NextResponse.json({ ok: true, moved: moved.moved ?? 0 });
      }
      case "rename":
        if (!row) return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა." }, { status: 404 });
        result = await renameCategory(row.id, row.slug, String(body.label ?? ""), row.label_ka, by);
        break;
      /**
       * The English label (0036). A separate action from „rename" because it
       * writes a different column and because an EMPTY value is meaningful
       * here — it means „no English", which the menu answers with the
       * Georgian — while an empty Georgian rename is a refusal.
       */
      case "english":
        if (!row) return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა." }, { status: 404 });
        result = await setCategoryEnglish(
          row.id, row.slug, String(body.label ?? ""), row.label_en, by,
        );
        break;
      case "show":
      case "hide":
        if (!row) return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა." }, { status: 404 });
        result = await setCategoryActive(row.id, row.slug, action === "show", by);
        break;
      case "order":
        if (!row) return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა." }, { status: 404 });
        result = await setCategoryOrder(row.id, row.slug, Number(body.order), by);
        break;
      case "delete":
        if (!row) return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა." }, { status: 404 });
        result = await deleteCategory(row.id, by);
        break;
      default:
        return NextResponse.json({ error: "უცნობი ქმედება." }, { status: 400 });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof AdminDbError ? err.message : "ვერ შეინახა." },
      { status: 503 },
    );
  }

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  /**
   * What the deletion actually did, in numbers, so the screen can say „37
   * პროდუქტი გადავიდა „სხვა\u201C-ში" instead of going quiet. `moved` is
   * counted inside the same transaction that moved them (0040), so it is
   * what happened rather than what was true before.
   */
  const done = "result" in result ? result.result : undefined;

  // the tree is cached for an hour on the storefront; without this the owner's
  // own change is the one thing they cannot see
  refreshStorefront();
  // the finder's category filter is built from this list
  revalidateTag(ADMIN_CATALOGUE_TAG, { expire: 0 });
  return NextResponse.json({ ok: true, done });
}
