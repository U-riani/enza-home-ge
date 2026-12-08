import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import { STOREFRONT_TAG } from "@/lib/cache-tags";

/**
 * „What the owner just saved must be on the shop now."
 *
 * One function, called by every admin route that changes something a customer
 * can see — so that „make the shop show this" is one instruction with one
 * definition, instead of a line that each new route has to remember to copy.
 *
 * WHAT IT DOES, AND WHAT WAS MEASURED (2026-11-19, Next 16.4.6):
 *
 *   · `revalidatePath("/", "layout")` drops the rendered pages beneath the
 *     root layout — the whole shop. MEASURED: it also drops the Supabase
 *     reads those pages were rendered from. A category page served 0
 *     database reads while cached, and 45 on the first visit after this call,
 *     so the data cache goes with the pages. That coupling is Next's own
 *     doing and is not written down as a guarantee;
 *   · `revalidateTag(STOREFRONT_TAG)` drops the same reads by name. It is
 *     belt and braces: it says in the code what is meant to happen instead of
 *     leaning on the coupling above, and it keeps working if that coupling
 *     ever changes.
 *
 * Both are lazy by design — Next marks the cache stale and rebuilds on the
 * next visit, so this returns immediately and the first visitor afterwards
 * gets fresh content. That is why it is safe to call on a 3,300-page site.
 *
 * 🔴 The bug this was built for was not a missing half. It was
 * `master/apply` — the import that creates, renames and hides products —
 * calling NEITHER, while every other write route called the first. It
 * refreshed the panel's own cache only, so the owner saw the new catalogue in
 * the panel and the shop went on serving the old one until the read expired
 * an hour later.
 *
 * It does NOT clear the admin panel's own caches: `ADMIN_CATALOGUE_TAG` and
 * `BLOB_JSON_TAG` are about what the owner sees in the panel, a separate
 * question, and the routes that need them say so themselves.
 */
export function refreshStorefront(): void {
  revalidatePath("/", "layout");
  revalidateTag(STOREFRONT_TAG, { expire: 0 });
}
