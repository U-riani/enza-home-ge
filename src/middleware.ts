import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Admin gate.
 *
 * Everything under /admin is refused unless the request carries the right
 * HTTP Basic credentials. Credentials come from env vars — if they are not set
 * the whole section is closed rather than left open, so a misconfigured
 * deployment fails safe.
 *
 * Staff accounts (§31.17) did NOT replace this. Basic stays the perimeter and
 * the account decides what a person may do inside it: swapping the perimeter
 * for a login screen in the same change would mean one mistake locks the owner
 * out of their own panel.
 *
 * 🔴 ROLE SEPARATION IS NOT DONE HERE, and it would be a mistake to add it.
 *
 * The owner's instruction of 2026-11-13 — SALES and VIEWER may work only in
 * orders and finance — is enforced in three places, none of them this file:
 *
 *   · `src/lib/admin-roles.ts`  the matrix itself, one list, diffable;
 *   · every `src/app/admin/**\/page.tsx`  `can(who.role, …)` or no screen;
 *   · every `src/app/api/admin/**\/route.ts`  `requirePermission(…)` before
 *     it writes anything.
 *
 * Middleware runs before any of that and cannot answer „which role is this".
 * The role lives in `public.staff`, a table with RLS and no policies that
 * only the service role may read — on purpose, so a session cannot read the
 * table that decides what the session may do. A path list here would be a
 * SECOND copy of the rule that cannot see the role it is deciding about: it
 * would drift from the matrix, and the day it drifted it would read as the
 * authority. `tests/admin-guards.sh` proves every screen and route carries
 * its own check, and `tests/role-reach.test.ts` proves the six screens the
 * owner named are exactly the ones those two roles can open.
 */

const USER = process.env.ADMIN_USER;
const PASS = process.env.ADMIN_PASSWORD;

function unauthorized(message: string) {
  return new NextResponse(message, {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Enza Home data management", charset="UTF-8"',
      "Cache-Control": "no-store",
    },
  });
}

/** Length-independent comparison, so a wrong guess leaks nothing via timing. */
function safeEqual(a: string, b: string) {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/**
 * Keeps a signed-in customer's session fresh.
 *
 * Supabase access tokens are short-lived, and only a response can write the
 * refreshed cookie back. This runs on the account and auth routes alone —
 * matching every page would mean a middleware hop in front of 3,204
 * prerendered product pages for a session they do not use.
 */
async function refreshSession(request: NextRequest) {
  const response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    },
  );
  // getUser() revalidates the token with Supabase; getSession() would trust
  // whatever the cookie claims
  await supabase.auth.getUser();
  return response;
}

export async function middleware(request: NextRequest) {
  if (!request.nextUrl.pathname.startsWith("/admin")
      && !request.nextUrl.pathname.startsWith("/api/admin")) {
    return refreshSession(request);
  }

  /**
   * The one request that cannot carry a password (item 3).
   *
   * When the browser uploads a picture straight to the blob store, the store
   * tells US it finished — a server-to-server POST that knows nothing about
   * the owner's Basic credentials and would be refused here for ever, which
   * would make every direct upload fail and fall back to the slow path.
   *
   * It is let through only in this exact shape, and it is not a hole: the
   * route behind it hands the body to `handleUpload`, which refuses anything
   * whose `x-vercel-signature` does not verify against the store's own token,
   * and refuses this door to any body that is not the completion callback.
   */
  if (request.method === "POST"
      && request.nextUrl.pathname === "/api/admin/media/upload"
      && request.headers.get("x-vercel-signature")) {
    return NextResponse.next();
  }

  if (!USER || !PASS) {
    return unauthorized(
      "ადმინისტრირების განყოფილება დახურულია: ADMIN_USER / ADMIN_PASSWORD არ არის კონფიგურირებული.",
    );
  }

  const header = request.headers.get("authorization");
  if (!header?.startsWith("Basic ")) return unauthorized("ავტორიზაცია საჭიროა.");

  let decoded = "";
  try {
    decoded = atob(header.slice(6));
  } catch {
    return unauthorized("ავტორიზაცია საჭიროა.");
  }

  const sep = decoded.indexOf(":");
  const user = sep === -1 ? decoded : decoded.slice(0, sep);
  const pass = sep === -1 ? "" : decoded.slice(sep + 1);

  if (!safeEqual(user, USER) || !safeEqual(pass, PASS)) {
    return unauthorized("არასწორი მონაცემები.");
  }

  // Basic is the perimeter; the staff session (§31.17) lives inside it and
  // needs the same cookie refresh as a customer's, or a rotated refresh token
  // would be issued to a Server Component that cannot store it and the next
  // request would sign the person out.
  const res = await refreshSession(request);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export const config = {
  matcher: [
    // the admin area: HTTP Basic
    "/admin/:path*",
    "/api/admin/:path*",
    /**
     * The customer's own pages: session refresh.
     *
     * `/:lang/account` since 2026-11-19 — the account pages live under the
     * language segment now, and a matcher of `/account/:path*` would have
     * matched only the redirect that leads to them, so a signed-in customer's
     * token would never have been refreshed again.
     *
     * `/auth/callback` kept its address deliberately: it is registered with
     * Supabase, and a language segment there would break every confirmation
     * and reset link already in somebody's inbox.
     */
    "/:lang/account/:path*",
    "/auth/:path*",
    "/api/auth/:path*",
  ],
};
