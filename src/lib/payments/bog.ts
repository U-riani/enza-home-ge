import "server-only";
import { createHash } from "node:crypto";
import { BOG_CALLBACK_PUBLIC_KEYS } from "@/lib/payments/bog-callback";
import {
  type BogEnvironment,
  type BogHosts,
  hostsFor,
  isAcceptableRedirect,
  readBogEnvironment,
} from "@/lib/payments/bog-env";

/**
 * Bank of Georgia's e-commerce API (§40).
 *
 * Written against the published contract at api.bog.ge/docs:
 *
 *   · token:   POST {oauth}/auth/realms/bog/protocol/openid-connect/token
 *              HTTP Basic client_id:client_secret, body `grant_type=client_credentials`
 *   · order:   POST {api}/ecommerce/orders
 *              the redirect target comes back as `_links.redirect.href`
 *   · receipt: GET  {api}/receipt/{order_id}
 *
 * 🔴 SANDBOX IS A DIFFERENT HOST, and this file used to claim the opposite.
 * Which hosts are used is `bog-env.ts`'s decision — read the defect written
 * out there before changing anything here. The short version: sandbox
 * credentials sent to the live OAuth server are refused with the exact wording
 * of a wrong secret, so a misrouted request is indistinguishable from a bad
 * key unless the host is reported alongside the refusal. It is, below.
 */

/** Resolved per call, never cached at module scope: a build-time read of
 * `BOG_ENVIRONMENT` would freeze the choice into a prerendered page, which is
 * how the card-enabled switch was silently inert once already. */
function hosts(): BogHosts {
  return hostsFor(readBogEnvironment(process.env.BOG_ENVIRONMENT).environment);
}

/**
 * The signing key the callback route must verify against.
 *
 * Lives here rather than in `bog-callback.ts` so that module stays pure and
 * reads no environment: the key is chosen on the server and handed in.
 */
export function bogCallbackPublicKey(): string {
  return BOG_CALLBACK_PUBLIC_KEYS[
    readBogEnvironment(process.env.BOG_ENVIRONMENT).environment
  ];
}

/** Which BoG this deployment is pointed at, for the readiness screen. */
export function bogEnvironment() {
  const choice = readBogEnvironment(process.env.BOG_ENVIRONMENT);
  return { ...choice, hosts: hostsFor(choice.environment) };
}

const CLIENT_ID = (process.env.BOG_PUBLIC_KEY ?? "").trim();
const CLIENT_SECRET = (process.env.BOG_SECRET_KEY ?? "").trim();

/**
 * The portal calls these two „Public key" and „Secret key"; the API calls them
 * `client_id` and `client_secret`. BoG's own auth page uses both namings for
 * the same pair, so the names this deployment already has are kept and mapped
 * here rather than renamed in Vercel.
 *
 * 🔴 „Public" is a misnomer worth knowing: it is the client id of an OAuth
 * client credentials pair. It is not the RSA key that verifies callbacks —
 * that one is published by BoG and lives in `bog-callback.ts`.
 */
export const BOG_CONFIGURED = Boolean(CLIENT_ID && CLIENT_SECRET);

export type BogFailure = { ok: false; error: string; detail?: string };

/** Access tokens last minutes, and every order creation needs one. */
let cached: { token: string; expires: number } | null = null;

async function token(): Promise<{ ok: true; token: string } | BogFailure> {
  if (cached && cached.expires > Date.now()) return { ok: true, token: cached.token };
  if (!BOG_CONFIGURED) return { ok: false, error: "BOG_NOT_CONFIGURED" };

  const h = hosts();

  let res: Response;
  try {
    res = await fetch(h.token, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`,
      },
      body: "grant_type=client_credentials",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, error: "BOG_UNREACHABLE" };
  }

  const raw = await res.text();
  if (!res.ok) {
    /**
     * The host is part of the detail on purpose. „Invalid client secret" from
     * the WRONG environment reads exactly like „Invalid client secret" from a
     * wrong key, and only the hostname tells the two apart.
     */
    return {
      ok: false,
      error: "BOG_AUTH_REFUSED",
      detail: `${res.status} @${new URL(h.token).hostname} ${raw.slice(0, 260)}`,
    };
  }

  let body: { access_token?: string; expires_in?: number };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return { ok: false, error: "BOG_AUTH_UNREADABLE", detail: raw.slice(0, 200) };
  }
  if (!body.access_token) {
    return { ok: false, error: "BOG_AUTH_NO_TOKEN", detail: raw.slice(0, 200) };
  }

  /**
   * 🔴 `expires_in` IS NOT TRUSTED AS SECONDS. BoG's own sample shows
   * `1634719923245` — a millisecond timestamp in a field documented as "the
   * number of seconds while the Token is active". Caching on that figure would
   * keep a dead token for fifty thousand years, so the value is only ever used
   * when it is small enough to be plausible, and the cache is capped either way.
   */
  const seconds = typeof body.expires_in === "number" && body.expires_in > 0 && body.expires_in <= 86_400
    ? body.expires_in
    : 300;
  // 30s of headroom so a token cannot expire between the check and the call
  cached = { token: body.access_token, expires: Date.now() + Math.max(30, seconds - 30) * 1000 };
  return { ok: true, token: body.access_token };
}

/**
 * Do these credentials work?
 *
 * 🔴 WHY A SET KEY IS NOT ENOUGH TO REPORT, and why this is not just a
 * boolean on the readiness screen: the first production probe of this
 * integration came back `BOG_AUTH_REFUSED` — the keys were present and BoG
 * rejected them. „Configured" has to mean „answered", and the OWNER has to be
 * able to read the bank's own reason, or the only trace is a customer who
 * cannot pay.
 *
 * Read-only: a token request creates no order and moves no money.
 */
export type BogProbe = {
  /** which BoG answered — always reported, including when nothing is set */
  environment: BogEnvironment;
  /** false when BOG_ENVIRONMENT held a word this app does not know */
  environmentRecognised: boolean;
} & (
  | { state: "absent" }
  | { state: "ok" }
  | { state: "refused"; detail: string }
  | { state: "unreachable" }
);

export async function probeBog(): Promise<BogProbe> {
  const env = bogEnvironment();
  const where = { environment: env.environment, environmentRecognised: env.recognised };

  if (!BOG_CONFIGURED) return { ...where, state: "absent" };
  // never the cached token: the point is to ask
  cached = null;
  const t = await token();
  if (t.ok) return { ...where, state: "ok" };
  if (t.error === "BOG_UNREACHABLE") return { ...where, state: "unreachable" };
  return {
    ...where,
    state: "refused",
    detail: `${t.error}${t.detail ? ` — ${t.detail}` : ""}`.slice(0, 300),
  };
}

/**
 * Whether the credentials look like they were pasted with something extra.
 *
 * A trailing newline or a stray space inside a secret is invisible in every
 * dashboard and makes HTTP Basic fail with a flat refusal — which is exactly
 * what a wrong key looks like. So the two states are told apart here rather
 * than guessed at.
 */
export function bogCredentialShape(): { idLength: number; secretLength: number; padded: boolean } {
  const raw = { id: process.env.BOG_PUBLIC_KEY ?? "", secret: process.env.BOG_SECRET_KEY ?? "" };
  return {
    idLength: CLIENT_ID.length,
    secretLength: CLIENT_SECRET.length,
    padded: raw.id !== raw.id.trim() || raw.secret !== raw.secret.trim(),
  };
}

export type BogBasketItem = {
  product_id: string;
  quantity: number;
  unit_price: number;
  description?: string;
};

export type BogOrderRequest = {
  /** our order number; BoG shows its first 25 characters on the statement */
  externalOrderId: string;
  total: number;
  basket: BogBasketItem[];
  callbackUrl: string;
  successUrl: string;
  failUrl: string;
  buyer?: { full_name?: string; masked_phone?: string; masked_email?: string };
  /** minutes the payment page stays open; BoG allows 2–1440 */
  ttlMinutes?: number;
};

export type BogOrderCreated = { ok: true; orderId: string; redirectUrl: string };

export async function createBogOrder(
  req: BogOrderRequest,
): Promise<BogOrderCreated | BogFailure> {
  const t = await token();
  if (!t.ok) return t;
  const h = hosts();

  const body = {
    callback_url: req.callbackUrl,
    external_order_id: req.externalOrderId,
    capture: "automatic",
    purchase_units: {
      currency: "GEL",
      total_amount: round2(req.total),
      basket: req.basket.map((i) => ({
        product_id: i.product_id,
        quantity: i.quantity,
        unit_price: round2(i.unit_price),
        ...(i.description ? { description: i.description.slice(0, 200) } : {}),
      })),
    },
    redirect_urls: { success: req.successUrl, fail: req.failUrl },
    ttl: Math.min(1440, Math.max(2, req.ttlMinutes ?? 30)),
    ...(req.buyer ? { buyer: req.buyer } : {}),
  };

  let res: Response;
  try {
    res = await fetch(`${h.api}/ecommerce/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${t.token}`,
        // the payment page follows the shop's language, not the browser's
        "Accept-Language": "ka",
        /**
         * Keyed on OUR order number, so a retried request — a dropped
         * response, a double click — returns the same BoG order instead of
         * opening a second payment for one basket.
         */
        "Idempotency-Key": uuidFrom(req.externalOrderId),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { ok: false, error: "BOG_UNREACHABLE" };
  }

  const raw = await res.text();
  if (!res.ok) {
    return { ok: false, error: "BOG_ORDER_REFUSED", detail: `${res.status} ${raw.slice(0, 400)}` };
  }

  let parsed: { id?: string; _links?: { redirect?: { href?: string } } };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    return { ok: false, error: "BOG_ORDER_UNREADABLE", detail: raw.slice(0, 200) };
  }

  const orderId = parsed.id;
  const redirectUrl = parsed._links?.redirect?.href;
  if (!orderId || !redirectUrl) {
    return { ok: false, error: "BOG_ORDER_INCOMPLETE", detail: raw.slice(0, 300) };
  }
  /**
   * 🔴 The browser is forwarded to this URL unread, which makes an unchecked
   * `_links.redirect.href` one bad response away from an open redirect with a
   * basket attached. A BoG hostname change will surface as a refused order,
   * which is a far better failure than a customer typing a card number
   * somewhere else.
   */
  if (!isAcceptableRedirect(redirectUrl, h)) {
    return {
      ok: false,
      error: "BOG_REDIRECT_UNEXPECTED",
      detail: redirectUrl.slice(0, 200),
    };
  }
  return { ok: true, orderId, redirectUrl };
}

export type BogPaymentDetails = {
  ok: true;
  orderId: string;
  externalOrderId: string | null;
  /** BoG's `order_status.key`: completed, rejected, processing, … */
  statusKey: string;
  /** `purchase_units.transfer_amount`, which arrives as a string */
  transferAmount: number | null;
  requestAmount: number | null;
  currency: string | null;
  transactionId: string | null;
  rejectReason: string | null;
};

/**
 * The authoritative answer.
 *
 * 🔴 WHY THIS EXISTS AND THE CALLBACK BODY IS NOT ENOUGH. The callback arrives
 * on a public URL that anyone can POST to. Its signature header is documented
 * as OPTIONAL, so refusing an unsigned one would risk dropping real payments,
 * and trusting one would let a stranger mark orders paid. Reading the state
 * back from BoG over our own authenticated connection removes the choice: the
 * callback only ever says „look again", and this says what is true.
 */
export async function getBogPaymentDetails(
  bogOrderId: string,
): Promise<BogPaymentDetails | BogFailure> {
  const t = await token();
  if (!t.ok) return t;
  const h = hosts();

  let res: Response;
  try {
    res = await fetch(`${h.api}/receipt/${encodeURIComponent(bogOrderId)}`, {
      headers: { Authorization: `Bearer ${t.token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, error: "BOG_UNREACHABLE" };
  }

  const raw = await res.text();
  if (!res.ok) {
    return { ok: false, error: "BOG_RECEIPT_REFUSED", detail: `${res.status} ${raw.slice(0, 300)}` };
  }

  let b: {
    order_id?: string;
    external_order_id?: string;
    order_status?: { key?: string };
    purchase_units?: { transfer_amount?: string | number; request_amount?: string | number; currency_code?: string };
    payment_detail?: { transaction_id?: string };
    reject_reason?: string;
  };
  try {
    b = JSON.parse(raw) as typeof b;
  } catch {
    return { ok: false, error: "BOG_RECEIPT_UNREADABLE", detail: raw.slice(0, 200) };
  }

  const key = b.order_status?.key;
  if (!b.order_id || !key) {
    return { ok: false, error: "BOG_RECEIPT_INCOMPLETE", detail: raw.slice(0, 300) };
  }

  return {
    ok: true,
    orderId: b.order_id,
    externalOrderId: b.external_order_id ?? null,
    statusKey: key,
    transferAmount: num(b.purchase_units?.transfer_amount),
    requestAmount: num(b.purchase_units?.request_amount),
    currency: b.purchase_units?.currency_code ?? null,
    transactionId: b.payment_detail?.transaction_id ?? null,
    rejectReason: b.reject_reason ?? null,
  };
}

/** The response gives amounts as strings („100.5"); a bad one must be null, not 0. */
function num(v: string | number | undefined): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * A stable UUID v4-shaped value for one order number.
 *
 * BoG's `Idempotency-Key` is documented as a UUID v4, and it has to be the
 * SAME on a retry — a random one would make every retry a new payment, which
 * is the opposite of what the header is for. So it is derived from the order
 * number rather than generated.
 */
function uuidFrom(seed: string): string {
  const h = createHash("sha256").update(seed).digest("hex");
  const v4 = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${
    ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)
  }${h.slice(17, 20)}-${h.slice(20, 32)}`;
  return v4;
}
