import { MEDIA_KEYS } from "@/lib/media";
import type { Permission } from "@/lib/admin-roles";

/**
 * What an upload ticket is being asked for, decided before anything is issued.
 *
 * Kept out of the route — and free of `server-only` — so the rule can be
 * tested on its own. A ticket is a write token for a public store, so „which
 * key is this and who may use it" is exactly the kind of decision that should
 * not be buried inside a callback.
 */

/** `product.<sku>` — one product's photograph. */
const PRODUCT_KEY = /^product\.[A-Za-z0-9._-]{1,40}$/;

export function isProductImageKey(key: string): boolean {
  return PRODUCT_KEY.test(key);
}

/**
 * The permission a key demands.
 *
 * An unknown key gets the STRICTER answer rather than the looser one: the
 * ticket issuer refuses it a moment later anyway, and a default that opens
 * the door while the caller works out what the key meant is the wrong way
 * round.
 */
export function permissionForImageKey(key: string): Permission {
  if (isProductImageKey(key)) return "catalogue.edit";
  if (MEDIA_KEYS.includes(key)) return "settings.write";
  return "settings.write";
}

/**
 * The `clientPayload` out of a client-token request body.
 *
 * Read defensively: this is a parsed JSON body from the network, and the SDK's
 * shape is not something to assume while deciding a permission.
 */
export function readClientPayload(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const payload = (body as { payload?: unknown }).payload;
  if (!payload || typeof payload !== "object") return "";
  const value = (payload as { clientPayload?: unknown }).clientPayload;
  return typeof value === "string" ? value : "";
}
