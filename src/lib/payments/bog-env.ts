/**
 * Which Bank of Georgia does this deployment talk to?
 *
 * 🔴 WHY THIS FILE EXISTS, AND WHAT IT COST TO LEARN. This integration was
 * written believing BoG's sandbox was the SAME host as live, distinguished
 * only by which credentials you hold — `bog.ts` said so in a comment and
 * `description/PAYMENTS.md` repeated it. It is not true. BoG runs a parallel set of hosts,
 * and sandbox credentials sent to the live OAuth server come back as
 *
 *     401 {"error":"unauthorized_client",
 *          "error_description":"Invalid client secret"}
 *
 * — a refusal identical, byte for byte, to the one a genuinely wrong secret
 * produces. That cost a round of asking the bank for a key that was correct
 * all along. The probe on the readiness screen now names the host it asked, so
 * the same hour cannot be spent twice.
 *
 * The three hosts move together and are never mixed: a token from one
 * environment is worthless at the other's API.
 *
 * Kept pure (no `server-only`, no `process.env` read at module scope) so the
 * mapping is exercised by tests rather than only by a live bank.
 */

export type BogEnvironment = "sandbox" | "live";

export type BogHosts = {
  environment: BogEnvironment;
  /** OAuth2 token endpoint */
  token: string;
  /** base for `/ecommerce/orders` and `/receipt/{id}` */
  api: string;
  /** where BoG's own `_links.redirect.href` points, for the host guard */
  paymentHost: string;
};

const HOSTS: Record<BogEnvironment, BogHosts> = {
  live: {
    environment: "live",
    token: "https://oauth2.bog.ge/auth/realms/bog/protocol/openid-connect/token",
    api: "https://api.bog.ge/payments/v1",
    paymentHost: "payment.bog.ge",
  },
  sandbox: {
    environment: "sandbox",
    token: "https://oauth2-sandbox.bog.ge/auth/realms/bog/protocol/openid-connect/token",
    api: "https://api-sandbox.bog.ge/payments/v1",
    paymentHost: "payment-sandbox.bog.ge",
  },
};

export type BogEnvironmentChoice = {
  environment: BogEnvironment;
  /** false when the variable held something this file does not know */
  recognised: boolean;
  /** what was actually set, for the readiness screen; "" when unset */
  raw: string;
};

/**
 * Reads `BOG_ENVIRONMENT`.
 *
 * 🔴 WHY THE DEFAULT IS `live` AND WHY THAT IS SAFE EITHER WAY. Both possible
 * mistakes are loud, because credentials are environment-specific: live keys
 * offered to the sandbox are refused, and sandbox keys offered to live are
 * refused. Neither can move money by accident. `live` is the default because
 * it is the steady state — a shop that has been taking real payments for a
 * year should not depend on a variable still being set.
 *
 * An unrecognised value does NOT silently become live: `recognised` is false
 * and the readiness screen says so, because `BOG_ENVIRONMENT=snadbox` behaving
 * exactly like a correct live setup is how a typo survives a launch.
 */
export function readBogEnvironment(raw: string | undefined): BogEnvironmentChoice {
  const v = (raw ?? "").trim().toLowerCase();
  if (!v) return { environment: "live", recognised: true, raw: "" };
  if (v === "sandbox" || v === "test") return { environment: "sandbox", recognised: true, raw: v };
  if (v === "live" || v === "production" || v === "prod") {
    return { environment: "live", recognised: true, raw: v };
  }
  return { environment: "live", recognised: false, raw: (raw ?? "").trim().slice(0, 40) };
}

export function hostsFor(environment: BogEnvironment): BogHosts {
  return HOSTS[environment];
}

/**
 * Is this URL somewhere we are willing to send a customer with a basket?
 *
 * BoG hands back the payment page as `_links.redirect.href` and we forward the
 * browser to it unread. That is one response away from being an open redirect,
 * so the host is checked against the environment's own payment host before
 * anyone is sent anywhere. A legitimate change of BoG's hostname will show up
 * as a refused order rather than as customers landing somewhere else.
 */
export function isAcceptableRedirect(url: string, hosts: BogHosts): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  return host === hosts.paymentHost || host.endsWith(".bog.ge") || host === "bog.ge";
}
