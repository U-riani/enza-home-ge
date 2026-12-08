/**
 * Which SMS gateway this deployment has, resolved from the environment.
 *
 * 🔴 THE DEFECT THIS EXISTS TO PREVENT. The client read `SMS_API_KEY` and
 * `SMS_SENDER`. Production has `GOSMS_API_KEY` and `SENDER_NAME` — the names
 * gosms.ge's own documentation uses. Both halves were "done", and phone
 * verification was silently off: `SMS_CONFIGURED` was false, so the launch
 * screen reported "not configured", the account page hid the verify button,
 * and `phoneGate` let every order through. Nothing failed; a configured
 * gateway simply did not exist as far as the code was concerned.
 *
 * So the names a real provider hands its customers are accepted, the variable
 * name itself names the provider when nothing else does, and the resolution is
 * pure and tested rather than three `process.env` reads in three files.
 */

export type SmsProvider = "gosms" | "smsoffice";

export type SmsConfig =
  | { ok: true; provider: SmsProvider; apiKey: string; sender: string }
  | { ok: false; provider: string; missing: "key" | "sender" | "provider" };

export type SmsEnv = {
  SMS_PROVIDER?: string;
  SMS_API_KEY?: string;
  SMS_SENDER?: string;
  /** what gosms.ge calls them, and what this deployment actually has */
  GOSMS_API_KEY?: string;
  SENDER_NAME?: string;
};

const KNOWN: SmsProvider[] = ["gosms", "smsoffice"];

export function smsConfig(env: SmsEnv = process.env as SmsEnv): SmsConfig {
  const explicit = (env.SMS_PROVIDER ?? "").trim().toLowerCase();
  const generic = (env.SMS_API_KEY ?? "").trim();
  const gosmsKey = (env.GOSMS_API_KEY ?? "").trim();
  const sender = ((env.SMS_SENDER || env.SENDER_NAME) ?? "").trim();

  /**
   * `GOSMS_API_KEY` is not a generic name — it names its gateway. So a
   * deployment that has only that one needs no second variable to be read
   * correctly, while `SMS_PROVIDER` still overrides everything.
   */
  const provider = explicit || (gosmsKey && !generic ? "gosms" : "smsoffice");
  const apiKey = generic || gosmsKey;

  if (!KNOWN.includes(provider as SmsProvider)) return { ok: false, provider, missing: "provider" };
  if (!apiKey) return { ok: false, provider, missing: "key" };
  if (!sender) return { ok: false, provider, missing: "sender" };
  return { ok: true, provider: provider as SmsProvider, apiKey, sender };
}

export function smsReady(env?: SmsEnv): boolean {
  return smsConfig(env).ok;
}

/** What the owner has to set, named exactly, for the launch screen. */
export function smsAction(env?: SmsEnv): string | undefined {
  const c = smsConfig(env);
  if (c.ok) return undefined;
  if (c.missing === "provider") return `SMS_PROVIDER="${c.provider}" უცნობია — gosms ან smsoffice`;
  if (c.missing === "key") return "Vercel → GOSMS_API_KEY (gosms.ge) ან SMS_API_KEY";
  return "Vercel → SENDER_NAME (gosms.ge-ში დადასტურებული) ან SMS_SENDER";
}
