import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { ADMIN_COOKIE } from "@/lib/auth/admin-cookie";

/** Refresh only routes that use a session. Permissions remain in staff-admin. */
export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const adminApi = path === "/api/admin" || path.startsWith("/api/admin/");
  const admin = adminApi || path === "/admin" || path.startsWith("/admin/");
  // Vercel's completion callback is independently signature-verified by handleUpload.
  if (path === "/api/admin/media/upload" && request.method === "POST"
      && request.headers.has("x-vercel-signature")) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let signedIn = false;
  if (url && key) {
    try {
      const supabase = createServerClient(url, key, {
        ...(admin ? { cookieOptions: { name: ADMIN_COOKIE, httpOnly: true, sameSite: "lax" as const } } : {}),
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (list) => {
            for (const { name, value } of list) request.cookies.set(name, value);
            const next = NextResponse.next({ request });
            for (const cookie of response.cookies.getAll()) next.cookies.set(cookie);
            for (const { name, value, options } of list) next.cookies.set(name, value, options);
            response = next;
          },
        },
      });
      const { data, error } = await supabase.auth.getUser();
      signedIn = !error && Boolean(data.user);
    } catch {
      // The admin page shows login; protected handlers refuse the request.
    }
  }

  // The login/logout endpoint must remain reachable without a session.
  if (adminApi && path !== "/api/admin/session" && !signedIn) {
    const denied = NextResponse.json({ error: "შედით თქვენი ანგარიშით." }, { status: 401 });
    for (const cookie of response.cookies.getAll()) denied.cookies.set(cookie);
    denied.headers.set("Cache-Control", "private, no-store");
    return denied;
  }
  if (admin) response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/api/admin/:path*",
    "/:lang/account/:path*",
    "/auth/:path*",
    "/api/auth/:path*",
  ],
};
