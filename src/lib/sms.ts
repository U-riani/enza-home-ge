import "server-only";
import { smsConfig, type SmsProvider } from "@/lib/sms-config";

/**
 * Sends the one-time code.
 *
 * Unlike the email notification, this one must NEVER fail quietly. A silent
 * inbox costs the owner a callback; a silently undelivered code tells a
 * customer "we sent it" and then rejects every number they type. So when no
 * provider is configured, or the provider refuses, the caller is told, and the
 * customer is told.
 *
 * Which gateway, and under which variable names, is `sms-config`'s decision —
 * see the defect written out there. Adding a third gateway is a `case` here
 * and a name in that file, and nothing anywhere else.
 */

const CONFIG = smsConfig();

export const SMS_CONFIGURED = CONFIG.ok;

export type SmsResult = { ok: true } | { ok: false; error: string };

const GENERIC = "SMS გაგზავნა ვერ მოხერხდა — სცადეთ თავიდან.";
const TIMEOUT_MS = 15_000;

/** Georgian numbers, normalised to the 995XXXXXXXXX the gateways expect. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("995") && digits.length === 12) return digits;
  if (digits.length === 9 && digits.startsWith("5")) return `995${digits}`;
  if (digits.startsWith("00995") && digits.length === 14) return digits.slice(2);
  return null;
}

async function sendViaSmsOffice(key: string, sender: string, to: string, text: string): Promise<SmsResult> {
  const url = new URL("https://smsoffice.ge/api/v2/send/");
  url.searchParams.set("key", key);
  url.searchParams.set("destination", to);
  url.searchParams.set("sender", sender);
  url.searchParams.set("content", text);

  let res: Response;
  try {
    res = await fetch(url, { method: "GET", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return { ok: false, error: GENERIC };
  }
  const body = (await res.text()).trim();
  // the gateway answers 200 with a status body, so the body is the real result
  if (!res.ok || /error|invalid|fail/i.test(body)) {
    console.error("[sms] smsoffice refused:", res.status, body.slice(0, 200));
    return { ok: false, error: GENERIC };
  }
  return { ok: true };
}

/**
 * gosms.ge — POST /api/sendsms with the key in the JSON body.
 *
 * Read off the gateway's own published client (`@gosmsge/gosmsge-node@4.6.0`,
 * `dist/index.js`) rather than guessed: `{ api_key, to, from, text, urgent }`,
 * and a refusal arrives as a non-2xx carrying `{ errorCode, message }`.
 *
 * 🔴 The three error codes that will actually happen here are the OWNER's, not
 * the customer's: 100 a wrong key, 101 a sender name gosms.ge has not approved,
 * 102 no credit left. All three look identical to a customer, so they are named
 * in the log — otherwise „სცადეთ თავიდან" is the only trace an exhausted
 * balance ever leaves, and every signed-in customer is stuck at checkout.
 */
async function sendViaGosms(key: string, sender: string, to: string, text: string): Promise<SmsResult> {
  let res: Response;
  try {
    res = await fetch("https://api.gosms.ge/api/sendsms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: key, to, from: sender, text, urgent: false }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, error: GENERIC };
  }

  const raw = await res.text();
  let body: { success?: boolean; errorCode?: number; message?: string } = {};
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    // a gateway that stops answering JSON is a refusal, not a success
  }

  if (!res.ok || body.success === false) {
    console.error("[sms] gosms refused:", res.status, gosmsReason(body.errorCode), raw.slice(0, 200));
    return { ok: false, error: customerErrorFor(body.errorCode) };
  }
  return { ok: true };
}

/** gosms.ge's own codes, for the log. */
function gosmsReason(code: number | undefined): string {
  switch (code) {
    case 100: return "code 100 INVALID_API_KEY — GOSMS_API_KEY არასწორია";
    case 101: return "code 101 INVALID_SENDER — SENDER_NAME არ არის დადასტურებული gosms.ge-ზე";
    case 102: return "code 102 INSUFFICIENT_BALANCE — ბალანსი ამოიწურა";
    case 103: return "code 103 INVALID_PARAMETERS";
    case 105: return "code 105 INVALID_PHONE";
    case 109: return "code 109 TOO_MANY_REQUESTS";
    case 110: return "code 110 ACCOUNT_LOCKED";
    default: return code === undefined ? "no error code" : `code ${code}`;
  }
}

/**
 * Only the two codes that really are about the number the customer typed say
 * so. An owner-side failure must not read as "your number is wrong".
 */
function customerErrorFor(code: number | undefined): string {
  if (code === 105) return "ნომერი არასწორ ფორმატშია.";
  if (code === 109 || code === 110) return "ძალიან ბევრი მცდელობა — სცადეთ მოგვიანებით.";
  return GENERIC;
}

/**
 * Does the gateway accept this key, and is there credit left?
 *
 * 🔴 WHY A SET KEY IS NOT ENOUGH TO REPORT. The moment an SMS gateway resolves,
 * `phoneGate` starts refusing checkout to every signed-in customer whose number
 * is unverified — so a key that is present and REJECTED, or a balance at zero,
 * does not degrade the shop quietly: it closes the checkout for exactly the
 * people who registered. „Configured" has to mean „answered", the way the
 * database probe on the same screen already does.
 *
 * Read-only: `sms-balance` sends nothing and spends no credit.
 */
export type SmsProbe =
  | { state: "off" }
  | { state: "ok"; provider: SmsProvider; balance: number | null }
  | { state: "refused"; provider: SmsProvider; reason: string }
  | { state: "unknown"; provider: SmsProvider };

export async function probeSms(): Promise<SmsProbe> {
  if (!CONFIG.ok) return { state: "off" };
  // smsoffice.ge has no balance endpoint in this client; nothing is claimed
  if (CONFIG.provider !== "gosms") return { state: "unknown", provider: CONFIG.provider };

  let res: Response;
  try {
    res = await fetch("https://api.gosms.ge/api/sms-balance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: CONFIG.apiKey }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // the gateway not answering right now is not proof the key is wrong
    return { state: "unknown", provider: "gosms" };
  }

  const raw = await res.text();
  let body: { success?: boolean; balance?: number; errorCode?: number; message?: string } = {};
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return { state: "unknown", provider: "gosms" };
  }

  if (!res.ok || body.success === false) {
    return { state: "refused", provider: "gosms", reason: gosmsReason(body.errorCode) };
  }
  return {
    state: "ok",
    provider: "gosms",
    balance: typeof body.balance === "number" ? body.balance : null,
  };
}

export async function sendVerificationSms(phone: string, code: string): Promise<SmsResult> {
  if (!CONFIG.ok) {
    return { ok: false, error: "SMS სერვისი ჯერ არ არის კონფიგურირებული." };
  }
  const to = normalisePhone(phone);
  if (!to) return { ok: false, error: "ნომერი არასწორ ფორმატშია." };

  const text = `Enza Home: დადასტურების კოდი ${code}`;
  switch (CONFIG.provider) {
    case "gosms":
      return sendViaGosms(CONFIG.apiKey, CONFIG.sender, to, text);
    case "smsoffice":
      return sendViaSmsOffice(CONFIG.apiKey, CONFIG.sender, to, text);
  }
}
