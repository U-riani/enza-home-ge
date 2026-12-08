import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { ADMIN_COOKIE } from "./admin-cookie";

/**
 * Supabase client that carries the signed-in customer's session.
 *
 * Reading cookies makes a route dynamic, which is why this is NEVER called
 * from the root layout or from a catalogue page: those 3,204 product pages are
 * prerendered, and one `cookies()` call in a shared layout would turn the whole
 * storefront into a per-request render. Only the account pages and the auth
 * routes use it.
 */
export async function supabaseServer(admin = false) {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      ...(admin ? { cookieOptions: { name: ADMIN_COOKIE, httpOnly: true, sameSite: "lax" as const } } : {}),
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            for (const { name, value, options } of list) store.set(name, value, options);
          } catch {
            // called from a Server Component, where cookies are read-only; the
            // refreshed session is written by the middleware instead
          }
        },
      },
    },
  );
}

/** The signed-in user, or null. Never throws. */
export async function currentUser() {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user;
}
