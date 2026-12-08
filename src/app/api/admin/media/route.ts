import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { refreshStorefront } from "@/lib/revalidate";
import { requirePermission } from "@/lib/staff-admin";
import { recordAdminAction } from "@/lib/admin-audit";
import { checkMediaUrl, MEDIA_KEYS } from "@/lib/media";
import {
  readMediaOverrides, uploadMedia, writeMediaOverrides,
} from "@/lib/store/media-store";
import { BLOB_JSON_TAG, ourBlobStoreId } from "@/lib/store/blob";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Replaces one editorial photograph, or puts the original back (§ admin).
 *
 * The file is stored first and the map is written only once the URL exists,
 * so a failed upload leaves the site showing the picture it showed before —
 * the same order the dataset publisher uses, for the same reason.
 *
 * The key must be one this site actually draws. Accepting any key would let
 * the map fill with slots nothing reads, and a picture nobody can see is
 * indistinguishable from one that did not upload.
 */
/**
 * Makes a change visible on the site.
 *
 * BOTH are needed and they do different jobs: `revalidateTag` drops the
 * CACHED READ of the registry — without it a page regenerates faithfully
 * from the old map, which is exactly what the owner saw — and
 * `revalidatePath` drops the rendered PAGES that draw it.
 */
function published(): void {
  revalidateTag(BLOB_JSON_TAG, { expire: 0 });
  refreshStorefront();
}

export async function POST(req: Request) {
  const gate = await requirePermission("settings.write");
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  const key = String(form.get("key") ?? "");
  if (!MEDIA_KEYS.includes(key)) {
    return NextResponse.json({ error: "უცნობი სურათის ველი." }, { status: 400 });
  }

  const overrides = await readMediaOverrides();

  // "restore" is its own action rather than an empty upload: deleting a value
  // by sending nothing is how an accidental empty form blanks a page
  if (form.get("restore") === "1") {
    delete overrides[key];
    await writeMediaOverrides(overrides);
    await recordAdminAction({
      entityType: "media", entityId: key, action: "RESTORE", by: gate.by,
    });
    published();
    return NextResponse.json({ ok: true, restored: true });
  }

  /**
   * The browser uploaded the file itself (item 3) and is now saying where it
   * landed. The URL is checked against the blob store and this slot's own
   * path — the server never saw the file, so this is the only thing standing
   * between a slot on the home page and an arbitrary address.
   */
  const uploaded = String(form.get("url") ?? "").trim();
  if (uploaded) {
    const verdict = checkMediaUrl(uploaded, key, ourBlobStoreId());
    if (!verdict.ok) {
      // the reason, not just the refusal: this message is read by one admin,
      // and „it does not belong to this store" with no detail is unfixable
      return NextResponse.json(
        { error: `მისამართი ამ საცავს არ ეკუთვნის — ${verdict.reason}` },
        { status: 400 },
      );
    }
    overrides[key] = uploaded;
    await writeMediaOverrides(overrides);
    await recordAdminAction({
      entityType: "media", entityId: key, action: "UPDATE", to: uploaded, by: gate.by,
    });
    published();
    return NextResponse.json({ ok: true, url: uploaded });
  }

  // kept as the fallback the browser uses when a direct upload cannot start:
  // a small file still travels fine through here, and an owner who cannot
  // replace a picture at all is a worse outcome than a slower upload
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "ფაილი არ აირჩა." }, { status: 400 });
  }

  const stored = await uploadMedia(key, file);
  if (!stored.ok) return NextResponse.json({ error: stored.error }, { status: 400 });

  overrides[key] = stored.url;
  await writeMediaOverrides(overrides);
  await recordAdminAction({
    entityType: "media", entityId: key, action: "UPDATE", to: stored.url, by: gate.by,
  });
  published();
  return NextResponse.json({ ok: true, url: stored.url });
}
