import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { refreshStorefront } from "@/lib/revalidate";
import { requirePermission } from "@/lib/staff-admin";
import { ADMIN_CATALOGUE_TAG, AdminDbError } from "@/lib/admin-db";
import { OVERRIDABLE_FIELDS, OVERRIDE_MAX, parseOverrideChanges, type OverridableField } from "@/lib/overrides";
import { visibilityBlock } from "@/lib/visibility";
import { ENGLISH_MAX, isEnglishField } from "@/lib/english";
import {
  addColour, addExtraCategory, clearHomeCategory, clearOverride,
  clearVariantGroup, productForEdit, removeColour,
  removeExtraCategory, setAdminImages, setEnglish, setHomeCategory, setOverride, setOverridesBatch,
  setVariantGroup, setVisibility, VARIANT_GROUP_MAX,
} from "@/lib/products-admin";
import { cleanIncoming, imageListProblem } from "@/lib/product-photos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The hand corrections for one product (owner's item 2).
 *
 * Every action names what it does rather than being inferred from an empty
 * value: clearing a correction and saving an empty one would otherwise be the
 * same request, and an accidental empty form would silently blank a field.
 */
export async function POST(req: Request, ctx: { params: Promise<{ sku: string }> }) {
  // §31.17: the permission, and the name that goes in the audit trail
  const gate = await requirePermission("catalogue.edit");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { sku } = await ctx.params;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const found = await productForEdit(sku).catch(() => null);
  if (!found) return NextResponse.json({ error: "პროდუქტი ვერ მოიძებნა." }, { status: 404 });

  const action = String(body.action ?? "");
  const by = gate.by;

  try {
    switch (action) {
      case "override.batch": {
        if(body.expectedUpdatedAt!==null&&typeof body.expectedUpdatedAt!=="string")return NextResponse.json({error:"არასწორი ვერსია."},{status:400});
        let changes:ReturnType<typeof parseOverrideChanges>;
        try{changes=parseOverrideChanges(body.changes);}catch(e){return NextResponse.json({error:e instanceof Error?e.message:"არასწორი მონაცემები."},{status:400});}
        await setOverridesBatch(sku,changes,body.expectedUpdatedAt as string|null,by);
        break;
      }
      case "override": {
        const field = String(body.field ?? "") as OverridableField;
        if (!OVERRIDABLE_FIELDS.includes(field)) {
          return NextResponse.json({ error: "ეს ველი არ იცვლება." }, { status: 400 });
        }
        const value = String(body.value ?? "").replace(/\s+/g, " ").trim();
        if (!value) {
          // emptying is "restore", which is its own button
          return NextResponse.json({ error: "ცარიელი მნიშვნელობა არ ინახება." }, { status: 400 });
        }
        if (value.length > OVERRIDE_MAX) {
          return NextResponse.json({ error: `მაქსიმუმ ${OVERRIDE_MAX} სიმბოლო.` }, { status: 400 });
        }
        await setOverride(sku, field, value, by);
        break;
      }
      /**
       * Take the product off the shop, or put it back.
       *
       * The flag is sent as a real boolean rather than „toggle whatever it is
       * now": two tabs open on the same product, or a double click, would
       * otherwise each flip the state and the second one would undo the
       * first without anybody noticing.
       */
      case "visibility": {
        if (typeof body.visible !== "boolean") {
          return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
        }
        await setVisibility(sku, body.visible, by);
        break;
      }
      /**
       * The English text (phase 3). ONE action for „save" and „clear": an
       * empty box means this product has no English, which is a real and
       * common state, not an error — the storefront then shows the Georgian.
       * Georgian text is the opposite case and keeps its own „restore"
       * button, because there a blank would mean „undo my correction".
       */
      case "english": {
        const field = body.field;
        if (!isEnglishField(field)) {
          return NextResponse.json({ error: "ეს ველი არ იცვლება." }, { status: 400 });
        }
        if (typeof body.value !== "string") {
          return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
        }
        if (body.value.length > ENGLISH_MAX[field] + 100) {
          return NextResponse.json(
            { error: `მაქსიმუმ ${ENGLISH_MAX[field]} სიმბოლო.` }, { status: 400 },
          );
        }
        await setEnglish(sku, field, body.value, by);
        break;
      }
      case "restore": {
        const field = String(body.field ?? "") as OverridableField;
        if (!OVERRIDABLE_FIELDS.includes(field)) {
          return NextResponse.json({ error: "ეს ველი არ იცვლება." }, { status: 400 });
        }
        await clearOverride(sku, field, by);
        break;
      }
      case "colour.add": {
        const name = String(body.name ?? "").trim();
        const hex = String(body.hex ?? "").trim();
        if (name.length < 2) {
          return NextResponse.json({ error: "ფერის სახელი მიუთითეთ." }, { status: 400 });
        }
        if (!/^#[0-9a-f]{6}$/i.test(hex)) {
          // the same rule the table itself enforces, said before the database
          // has to say it
          return NextResponse.json({ error: "ფერის კოდი #RRGGBB ფორმატში." }, { status: 400 });
        }
        await addColour(found.product.id, sku, name, hex, by);
        break;
      }
      case "colour.remove": {
        const id = String(body.id ?? "");
        const colour = found.colours.find((c) => c.id === id);
        if (!colour) return NextResponse.json({ error: "ფერი ვერ მოიძებნა." }, { status: 404 });
        await removeColour(id, sku, `${colour.name_ka} ${colour.hex}`, by);
        break;
      }
      case "category.add":
      case "category.remove": {
        const categoryId = String(body.categoryId ?? "");
        const category = found.categories.find((c) => c.id === categoryId);
        if (!category) {
          return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა." }, { status: 404 });
        }
        if (categoryId === found.product.category_id) {
          // the product's one home is set elsewhere; listing it twice would
          // make "which category is this in" ambiguous
          return NextResponse.json(
            { error: "ეს პროდუქტის მთავარი კატეგორიაა." }, { status: 400 },
          );
        }
        if (action === "category.add") {
          if (found.extra.includes(categoryId)) {
            return NextResponse.json({ ok: true, unchanged: true });
          }
          await addExtraCategory(found.product.id, sku, categoryId, category.slug, by);
        } else {
          await removeExtraCategory(found.product.id, sku, categoryId, category.slug, by);
        }
        break;
      }
      /**
       * § item 5. The group is a plain column, not an override, because this
       * route is the only thing that ever writes it — which is what makes a
       * hand-made family safe from the nightly sync and the Excel upload.
       */
      case "group.set": {
        const group = String(body.group ?? "").replace(/\s+/g, " ").trim();
        if (group.length < 2) {
          return NextResponse.json({ error: "ჯგუფის გასაღები მოკლეა." }, { status: 400 });
        }
        if (group.length > VARIANT_GROUP_MAX) {
          return NextResponse.json(
            { error: `მაქსიმუმ ${VARIANT_GROUP_MAX} სიმბოლო.` }, { status: 400 },
          );
        }
        await setVariantGroup(sku, group, by);
        break;
      }
      case "group.clear": {
        await clearVariantGroup(sku, by);
        break;
      }
      /**
       * Moving the product (owner's request, 2026-11-12).
       *
       * The category has to be one that EXISTS and is not a subcategory:
       * `products.category_id` is the product's one home, the thing the
       * breadcrumb and the SEO description each need a single answer for, so
       * a second-level category would make „which category is this in"
       * ambiguous in exactly the way `category.add` already refuses.
       */
      case "home.set": {
        const categoryId = String(body.categoryId ?? "");
        const category = found.categories.find((c) => c.id === categoryId);
        if (!category) {
          return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა." }, { status: 400 });
        }
        if (category.parent_id !== null) {
          return NextResponse.json(
            { error: "მთავარი კატეგორია ზედა დონის უნდა იყოს." }, { status: 400 },
          );
        }
        /**
         * The subcategories must belong to the category being moved into.
         * Anything else would put the product under a filter that does not
         * exist in its new home — the sidebar would offer it and find
         * nothing, or find this product in a place it is not.
         */
        const under = new Set(
          found.categories.filter((c) => c.parent_id === categoryId).map((c) => c.slug),
        );
        const raw = Array.isArray(body.subSlugs) ? body.subSlugs : [];
        const subs = raw.map((v) => String(v)).filter((v) => under.has(v));
        if (subs.length !== raw.length) {
          return NextResponse.json(
            { error: "ქვეკატეგორია ამ კატეგორიას არ ეკუთვნის." }, { status: 400 },
          );
        }
        await setHomeCategory(sku, categoryId, subs, by);
        break;
      }
      case "home.clear": {
        await clearHomeCategory(sku, by);
        break;
      }
      /**
       * The hand-set photographs (owner's request, 2026-11-12; a gallery
       * since 2026-11-21).
       *
       * ONE ACTION FOR THE WHOLE LIST. The panel stages every add, removal
       * and reorder and publishes them together, so what arrives here is the
       * gallery the owner is looking at — not a step towards it. That is
       * what makes „გამოქვეყნება" a single decision, a single entry in the
       * trail and a single refresh of the shop.
       *
       * An uploaded file reaches the browser as the URL the blob store gave
       * it, and a pasted address is already one, so there is one validation
       * and one stored shape for both. The browser has refused each of these
       * already; it is checked again here because the browser is not the
       * thing that decides what may be stored, and a third time by migration
       * 0038's trigger.
       */
      case "images.publish": {
        const urls = cleanIncoming(body.urls);
        const problem = imageListProblem(urls);
        if (problem) return NextResponse.json({ error: problem }, { status: 400 });
        await setAdminImages(sku, urls, by);
        break;
      }
      default:
        return NextResponse.json({ error: "უცნობი ქმედება." }, { status: 400 });
    }
  } catch (err) {
    /**
     * A refusal is not a failure, and must not read like one. „ვერ შეინახა"
     * next to a switch that will not move tells the owner nothing about why,
     * and the why — the product is inactive in the business's own data — is
     * the whole answer.
     */
    const raw = err instanceof Error ? err.message : "";
    if(raw.includes("PRODUCT_EDIT_STALE"))return NextResponse.json({error:"პროდუქტი სხვა ცვლილებით განახლდა. გადაამოწმეთ და თავიდან გახსენით რედაქტორი."},{status:409});
    if (raw.includes("PRODUCT_INACTIVE")) {
      return NextResponse.json({ error: visibilityBlock("inactive") }, { status: 409 });
    }
    if (raw.includes("PRODUCT_NOT_FOUND")) {
      return NextResponse.json({ error: "პროდუქტი ვერ მოიძებნა." }, { status: 404 });
    }
    return NextResponse.json(
      { error: err instanceof AdminDbError ? err.message : "ვერ შეინახა." },
      { status: 503 },
    );
  }

  // the catalogue is cached for an hour; without this the admin saves a
  // correction and keeps seeing the old value on the site
  refreshStorefront();
  /**
   * …and the admin finder caches its own catalogue read for a minute, so the
   * corrected name has to clear that too — otherwise the list the owner just
   * came from still shows the old one.
   *
   * `{ expire: 0 }` rather than the recommended `"max"`: that profile serves
   * stale content while it refetches, which is right for a public page and
   * wrong here. The person who made this correction is about to look at the
   * list for it.
   */
  revalidateTag(ADMIN_CATALOGUE_TAG, { expire: 0 });
  return NextResponse.json({ ok: true });
}
