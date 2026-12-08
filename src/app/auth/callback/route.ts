import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/auth/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { DEFAULT_LOCALE, isLocale, withLocale } from "@/lib/locale";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Where Supabase sends the customer back to.
 *
 * 🔴 THIS ADDRESS HAS NO LANGUAGE SEGMENT, deliberately (2026-11-19). When the
 * shop moved to `/ka/...` and `/en/...` every other page moved with it; this
 * one did not, because the address is registered with Supabase and written
 * into every confirmation and reset e-mail already sent. A language segment
 * here would break links that are sitting in people's inboxes.
 *
 * It is a Route Handler, so `next/root-params` cannot tell it which language
 * the customer was reading — Next does not support that yet. It accepts a
 * `?lang=` hint if one is ever added to the redirect Supabase is given, and
 * otherwise sends the customer to the Georgian account page, which is the
 * shop's own language. Someone who registered in English lands on a Georgian
 * page with the switch one click away; the alternative was a confirmation
 * link that does not work at all.
 *
 * Covers both shapes: an OAuth sign-in or a PKCE email link returns a `code`
 * to exchange for a session, and a custom-template link returns a
 * `token_hash` to verify. Either way the session cookie is written here and
 * the customer lands on their account page.
 *
 * WHAT THE CUSTOMER IS TOLD. Supabase confirms the address on its own side
 * BEFORE it redirects here — reaching this route with a code means the
 * confirmation already happened. So a failed exchange is not a failed
 * confirmation, and the commonest failure is not an error at all: opening the
 * email on a phone after registering on a desktop leaves no PKCE verifier in
 * this browser, and Supabase's own message for it is three English sentences
 * about storage. The outcome is therefore reduced to four states that
 * `/account` can say something true and short about.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const supabase = await supabaseServer();

  let failed: string | null = null;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) failed = error.message;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) failed = error.message;
  } else {
    failed = "ბმული არასრულია.";
  }

  const hint = url.searchParams.get("lang");
  const locale = isLocale(hint) ? hint : DEFAULT_LOCALE;
  const to = new URL(withLocale(locale, "/account"), url.origin);

  if (!failed) {
    // a recovery link signs the customer in so they can choose a new password
    to.searchParams.set(type === "recovery" ? "set_password" : "welcome", "1");
  } else if (/verifier|storage|pkce/i.test(failed)) {
    // this browser cannot finish the session — but what that means for the
    // customer depends on which link it was: a confirmation has already done
    // its job, while a reset still needs to happen somewhere
    to.searchParams.set(type === "recovery" ? "reset_elsewhere" : "confirmed", "1");
  } else {
    to.searchParams.set("error", "link");
  }
  return NextResponse.redirect(to);
}
