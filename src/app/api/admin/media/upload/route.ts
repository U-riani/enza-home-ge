import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { requirePermission } from "@/lib/staff-admin";
import { MEDIA_KEYS } from "@/lib/media";
import { isProductImageKey, permissionForImageKey, readClientPayload } from "@/lib/upload-keys";
import { MEDIA_MAX_BYTES, MEDIA_TYPES } from "@/lib/store/media-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Issues a one-file upload ticket so the browser can send the picture
 * STRAIGHT to the blob store (owner's item 3).
 *
 * Why not keep posting the file to the server: a photograph used to travel
 * twice — browser → this function → blob store — and a serverless request
 * body stops at about 4.5 MB, which is smaller than a photograph taken on a
 * phone. The owner would have seen a failure with no useful message. Now the
 * file goes once, directly, and this route only says "yes, that one, that
 * size, at that path".
 *
 * The ticket is deliberately narrow: one known slot, picture types only, and
 * the size ceiling the store already enforced. A ticket is the only thing
 * this route hands out, so it may not be wider than the upload it allows.
 */
export async function POST(req: Request) {
  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "არასწორი მოთხოვნა." }, { status: 400 });
  }

  /**
   * Two different callers reach this route, and they are told apart here.
   *
   *   · the OWNER'S BROWSER asks for a ticket. It comes through the admin
   *     perimeter and must hold the permission, like every other write;
   *   · the BLOB STORE reports that the upload finished. It is a machine with
   *     no password, so the middleware lets it past the perimeter when it
   *     carries a signature — and the signature is checked below, by
   *     `handleUpload`, against the store's own token.
   *
   * The second door is narrow on purpose: a signature header must not be
   * usable to ask for a ticket, which would be an unauthenticated write token
   * for anyone who sent one.
   */
  const signed = Boolean(req.headers.get("x-vercel-signature"));
  const type = typeof body === "object" && body && "type" in body ? String(body.type) : "";
  if (signed) {
    if (type !== "blob.upload-completed") {
      return NextResponse.json({ error: "ამ გზით მხოლოდ დასრულება მოდის." }, { status: 400 });
    }
  } else {
    /**
     * WHICH permission depends on WHAT is being uploaded.
     *
     * Two kinds of picture come through this one route: an editorial banner,
     * which is a site setting, and a product photograph, which is catalogue
     * work. A single `settings.write` gate would mean the person who may
     * correct a product's text may not replace its photograph — and would
     * hand everyone who may change a banner the ability to change the
     * catalogue's pictures. The payload says which it is, so it is read
     * before the gate rather than after it.
     */
    const gate = await requirePermission(permissionForImageKey(readClientPayload(body)));
    if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  try {
    const result = await handleUpload({
      // explicit for the same reason the reads are: never let the SDK fall
      // back to OIDC, which is authorised differently from this store's token
      token: process.env.BLOB_READ_WRITE_TOKEN,
      request: req,
      body,
      onBeforeGenerateToken: async (_pathname, clientPayload) => {
        const key = String(clientPayload ?? "");
        // a known editorial slot, or one product's photograph — nothing else
        if (!MEDIA_KEYS.includes(key) && !isProductImageKey(key)) {
          throw new Error("უცნობი სურათის ველი.");
        }
        return {
          allowedContentTypes: MEDIA_TYPES,
          maximumSizeInBytes: MEDIA_MAX_BYTES,
          addRandomSuffix: true,
          // a year: the file name already changes when the picture does
          cacheControlMaxAge: 60 * 60 * 24 * 365,
          tokenPayload: key,
        };
      },
      /**
       * Nothing is recorded here, on purpose.
       *
       * This callback is delivered by Vercel's own servers, which cannot
       * reach a development machine — so a registry written here would work
       * in production and silently not work anywhere else. The browser makes
       * the registry call itself once the upload finishes, which behaves the
       * same in both places and leaves the old picture on screen if it never
       * happens.
       */
      onUploadCompleted: async () => {},
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ატვირთვა ვერ დაიწყო." },
      { status: 400 },
    );
  }
}
