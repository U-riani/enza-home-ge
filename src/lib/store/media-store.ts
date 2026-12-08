import "server-only";
import { put } from "@vercel/blob";
import { BLOB_CONFIGURED, readJson, readJsonState, writeJson } from "@/lib/store/blob";
import { cleanOverrides, type MediaOverrides } from "@/lib/media";

/**
 * Where a replaced editorial photograph lives (§ admin).
 *
 * Two different things are stored, and they are deliberately different kinds:
 *
 *   · the FILE goes to a PUBLIC blob, because a visitor's browser has to
 *     fetch it. Every other blob in this project is private — the datasets
 *     are the owner's business data — so this is the one place `access:
 *     "public"` is correct, and it is correct only because the content is a
 *     picture already published on the site;
 *   · the MAP of slot → URL is a private JSON written through the same
 *     atomic path the datasets use, so a half-written map can never be read.
 *
 * Nothing here deletes an old file. A replaced picture may still be in a
 * cached page, a search result or somebody's open tab, and the cost of
 * keeping a few hundred kilobytes is nothing beside a broken image.
 */

const MAP_PATH = "data/media/current.json";
export { BLOB_CONFIGURED };

/** The owner's replacements, or an empty map before the first upload. */
export async function readMediaOverrides(): Promise<MediaOverrides> {
  if (!BLOB_CONFIGURED) return {};
  // honest-read-ok: the STOREFRONT must never break over a banner; the failure
  // is logged by `readJson` and shown by `readMediaOverridesState` in the admin
  const raw = await readJson<MediaOverrides>(MAP_PATH).catch(() => null);
  return cleanOverrides(raw);
}

/**
 * The same map, with the reason when it could not be read (admin screen).
 *
 * The storefront must carry on with its defaults; an admin looking at a list
 * of "original" pictures deserves to know whether that is because nothing has
 * been replaced or because the store is unreachable.
 */
export async function readMediaOverridesState(): Promise<
  { ok: true; overrides: MediaOverrides } | { ok: false; error: string }
> {
  if (!BLOB_CONFIGURED) return { ok: true, overrides: {} };
  const state = await readJsonState<MediaOverrides>(MAP_PATH);
  if (!state.ok) return state;
  return { ok: true, overrides: cleanOverrides(state.value) };
}

export async function writeMediaOverrides(next: MediaOverrides): Promise<void> {
  await writeJson(MAP_PATH, cleanOverrides(next));
}

/** Pictures only, and small enough that a page stays quick. */
export const MEDIA_MAX_BYTES = 4 * 1024 * 1024;
export const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

export type UploadResult = { ok: true; url: string } | { ok: false; error: string };

/**
 * Stores one uploaded picture and returns the URL to serve it from.
 *
 * The key is part of the path so the blob store reads like the site, and a
 * random suffix keeps every version — overwriting in place would change a
 * picture that other pages may still be pointing at.
 */
export async function uploadMedia(
  key: string,
  file: File,
): Promise<UploadResult> {
  if (!BLOB_CONFIGURED) {
    return { ok: false, error: "BLOB_READ_WRITE_TOKEN არ არის კონფიგურირებული." };
  }
  if (!MEDIA_TYPES.includes(file.type)) {
    return { ok: false, error: "დაშვებულია მხოლოდ JPEG, PNG, WebP ან AVIF." };
  }
  if (file.size > MEDIA_MAX_BYTES) {
    return {
      ok: false,
      error: `ფაილი ${Math.round(MEDIA_MAX_BYTES / 1024 / 1024)} MB-ზე დიდია.`,
    };
  }
  const extension = file.type.split("/")[1].replace("jpeg", "jpg");
  const blob = await put(`media/${key}.${extension}`, file, {
    // the same credential the reads use; see `blobToken` in store/blob.ts
    token: process.env.BLOB_READ_WRITE_TOKEN || undefined,
    access: "public",
    contentType: file.type,
    addRandomSuffix: true,
    cacheControlMaxAge: 60 * 60 * 24 * 365,
  });
  return { ok: true, url: blob.url };
}
