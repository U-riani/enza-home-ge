import { createVerify } from "node:crypto";
import type { BogEnvironment } from "@/lib/payments/bog-env";

/**
 * What arrives on the public callback URL, and what may be believed.
 *
 * Deliberately pure and without `server-only`, so every decision below is
 * exercised by a test rather than only by a live bank.
 */

/**
 * BoG's callback signing keys, published inline on
 * api.bog.ge/docs/en/payments/standard-process/callback (live) and
 * api.bog.ge/docs/sandbox/payments/standard-process/callback (sandbox).
 *
 * 🔴 THE TWO KEYS ARE DIFFERENT, and this file used to hold only the live one.
 * Sandbox callbacks are signed with the sandbox private key, so verifying them
 * against the live key yields `invalid` for a perfectly genuine callback —
 * which in this app means an alert to the owner reading „someone is forging
 * callbacks" on every single sandbox test. Read `bog-env.ts` for why the
 * environments are separate at all.
 *
 * These are verification keys, not secrets, which is why they are committed
 * rather than configured — a key in an env var could be swapped by whoever can
 * set env vars, and there would then be nothing left to verify against.
 */
export const BOG_CALLBACK_PUBLIC_KEYS: Record<BogEnvironment, string> = {
  live: [
    "-----BEGIN PUBLIC KEY-----",
    "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAu4RUyAw3+CdkS3ZNILQh",
    "zHI9Hemo+vKB9U2BSabppkKjzjjkf+0Sm76hSMiu/HFtYhqWOESryoCDJoqffY0Q",
    "1VNt25aTxbj068QNUtnxQ7KQVLA+pG0smf+EBWlS1vBEAFbIas9d8c9b9sSEkTrr",
    "TYQ90WIM8bGB6S/KLVoT1a7SnzabjoLc5Qf/SLDG5fu8dH8zckyeYKdRKSBJKvhx",
    "tcBuHV4f7qsynQT+f2UYbESX/TLHwT5qFWZDHZ0YUOUIvb8n7JujVSGZO9/+ll/g",
    "4ZIWhC1MlJgPObDwRkRd8NFOopgxMcMsDIZIoLbWKhHVq67hdbwpAq9K9WMmEhPn",
    "PwIDAQAB",
    "-----END PUBLIC KEY-----",
  ].join("\n"),
  sandbox: [
    "-----BEGIN PUBLIC KEY-----",
    "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqczfAuhtxw2iF68kS0Hy",
    "bGSv0ZlDAjsXh6VC8avDl3Vxa9qCn6Pzl37Tl2Z21WodiISLeXdhCtOMTeLNUBeb",
    "CYD31y2/MwnhLYqlCk2bOh29fyPc1iT5Eu/k/1IaNRrK9/UVZaTkhOMeEm+aL4y8",
    "5XsE4UjqftEmwrAdbO2G4cCpuoMC9ZXG9gAdr2BFN6i2Vt9eCen5Poj7E1ik7s8T",
    "GyzploVV0NflhwBGeWnvQANUQGr87gsP5k2JG1z5EwnMybJQ7i3XT726rJMaV6QW",
    "sY5hP72Mtv1I1zL2d9FXm9FWOzbpcXCyxuEBXvqqOHzogri8C7KRRYKyk97Ri7D6",
    "8wIDAQAB",
    "-----END PUBLIC KEY-----",
  ].join("\n"),
};

/**
 * Kept as the live key so an older call site cannot silently become unverified.
 * New code passes the environment's key explicitly.
 */
export const BOG_CALLBACK_PUBLIC_KEY = BOG_CALLBACK_PUBLIC_KEYS.live;

export type SignatureVerdict = "valid" | "invalid" | "absent";

/**
 * SHA256withRSA over the RAW body, before any parsing.
 *
 * 🔴 THE ORDER MATTERS AND BOG SAYS SO: "It is essential to execute this
 * verification before the deserialization of the request body, ensuring that
 * the order of fields remains unchanged." Verifying a re-serialised object
 * would fail for a body that is perfectly genuine, because `JSON.stringify`
 * does not reproduce byte-for-byte what was sent.
 *
 * The docs do not state the signature's encoding. Base64 is what the header
 * carries in practice, and hex is accepted as a fallback so a sandbox that
 * differs is a logged curiosity rather than a dropped payment — the verdict is
 * never used to AUTHORISE anything on its own (see `bog.ts`'s receipt read).
 */
export function verifyCallbackSignature(
  rawBody: string | Buffer,
  header: string | null,
  publicKey: string = BOG_CALLBACK_PUBLIC_KEY,
): SignatureVerdict {
  const sig = (header ?? "").trim();
  if (!sig) return "absent";

  const body = typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody;
  for (const encoding of ["base64", "hex"] as const) {
    let bytes: Buffer;
    try {
      bytes = Buffer.from(sig, encoding);
    } catch {
      continue;
    }
    if (bytes.length === 0) continue;
    try {
      const v = createVerify("RSA-SHA256");
      v.update(body);
      v.end();
      if (v.verify(publicKey, bytes)) return "valid";
    } catch {
      // a malformed key or signature is simply not a valid one
    }
  }
  return "invalid";
}

export type CallbackClaim = {
  /** BoG's own order id — the only field this app acts on */
  orderId: string;
  /** our order number, as we sent it; informational only */
  externalOrderId: string | null;
  /** what the callback claims the status is; NOT believed, only logged */
  claimedStatus: string | null;
};

/**
 * Reads the two identifiers out of a callback body.
 *
 * Nothing else is taken from it. The amount and the status are read back from
 * BoG over an authenticated connection, because this body arrived on a URL
 * with no authentication at all — so the only thing it is allowed to do is
 * name which order to go and check.
 */
export function readCallbackClaim(body: unknown): CallbackClaim | null {
  if (!body || typeof body !== "object") return null;
  const outer = body as { event?: unknown; body?: unknown };
  const inner = (outer.body ?? body) as Record<string, unknown>;
  if (!inner || typeof inner !== "object") return null;

  const orderId = typeof inner.order_id === "string" ? inner.order_id.trim() : "";
  if (!orderId) return null;

  const status = inner.order_status;
  const claimed =
    status && typeof status === "object" && typeof (status as { key?: unknown }).key === "string"
      ? ((status as { key: string }).key)
      : null;

  return {
    orderId,
    externalOrderId:
      typeof inner.external_order_id === "string" && inner.external_order_id.trim()
        ? inner.external_order_id.trim()
        : null,
    claimedStatus: claimed,
  };
}

/**
 * BoG's `order_status.key` → what this shop does about it.
 *
 * `completed` is the only value that releases goods, and `rejected` the only
 * one that marks an attempt dead. Everything else — `created`, `processing`,
 * `auth_requested`, `blocked` — is „not yet", and a „not yet" treated as a
 * failure would cancel a card that is merely waiting for a 3-D Secure code.
 *
 * The partial values are deliberately NOT successes. `partial_completed` and
 * the refund states mean an amount other than the order's was moved, and this
 * shop has no way to serve half a sofa: they are left for a person to look at.
 */
export type Settlement = "paid" | "failed" | "pending" | "review";

export function settlementFor(statusKey: string): Settlement {
  switch (statusKey) {
    case "completed":
      return "paid";
    case "rejected":
      return "failed";
    case "created":
    case "processing":
    case "auth_requested":
    case "blocked":
      return "pending";
    case "partial_completed":
    case "refund_requested":
    case "refunded":
    case "refunded_partially":
      return "review";
    default:
      // an unknown status is „not yet", never „paid": BoG may add states, and
      // a new word must not be able to settle an order by surprise
      return "pending";
  }
}
