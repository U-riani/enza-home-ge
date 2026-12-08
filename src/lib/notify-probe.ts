import "server-only";

/**
 * Does Resend accept this key, and is a domain of ours verified?
 *
 * 🔴 THE SILENT FAILURE THIS CATCHES IS ONE THIS SITE HAS ALREADY HAD. The
 * configured sender was on a domain nobody had verified, so Resend answered
 * 403 to every notification the site ever sent — requests included — and the
 * only trace was a line in the server log. „The key is set" was true the whole
 * time. So the readiness screen asks Resend instead of asking the environment,
 * exactly as it does for the database, for gosms.ge and for the bank.
 *
 * Read-only: listing domains sends no mail.
 */

const API_KEY = (process.env.RESEND_API_KEY ?? "").trim();
const FROM = (process.env.NOTIFY_EMAIL_FROM ?? "").trim();

export type EmailProbe =
  | { state: "absent" }
  | { state: "refused"; detail: string }
  | { state: "unreachable" }
  | {
      state: "ok";
      /** domains Resend reports as verified, if any */
      verified: string[];
      /** whether the address we send FROM is on one of them */
      senderVerified: boolean;
      sender: string;
    };

export async function probeEmail(): Promise<EmailProbe> {
  if (!API_KEY) return { state: "absent" };

  let res: Response;
  try {
    res = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${API_KEY}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { state: "unreachable" };
  }

  const raw = await res.text();
  if (!res.ok) {
    return { state: "refused", detail: `${res.status} ${raw.slice(0, 200)}` };
  }

  let body: { data?: { name?: string; status?: string }[] };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return { state: "unreachable" };
  }

  const verified = (body.data ?? [])
    .filter((d) => d.status === "verified" && d.name)
    .map((d) => d.name!);

  /**
   * The address actually used, including the fallback `notify.ts` applies when
   * `NOTIFY_EMAIL_FROM` is unset — reporting the configured value would hide
   * the case where mail is going out from a generic Resend address.
   */
  const sender = FROM || "Enza Home <onboarding@resend.dev>";
  const domain = sender.match(/@([^\s>]+)/)?.[1]?.toLowerCase() ?? "";

  return {
    state: "ok",
    verified,
    senderVerified: verified.some((d) => d.toLowerCase() === domain),
    sender,
  };
}
