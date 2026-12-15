import { isSessionRejection } from "@/lib/auth/verification";
import { reportFailure } from "@/lib/diagnostics";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { privateHeaders } from "@/lib/auth/http";

export async function proxy(request: NextRequest) {
  const { url, key } = getSupabaseConfig();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        const previousCookies = response.cookies.getAll();
        response = NextResponse.next({ request });
        previousCookies.forEach(cookie => response.cookies.set(cookie));
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });
  // Proxy refreshes cookies; authoritative authorization remains in each DAL/API.
  // Transient verification failures must not redirect a valid session to login.
  let unauthenticated = false;
  try {
    const { data, error } = await supabase.auth.getClaims();
    unauthenticated = error ? isSessionRejection(error) : !data?.claims;
    if (error && !unauthenticated) reportFailure("AUTH_PROXY", error);
  } catch (error) {
    unauthenticated = isSessionRejection(error);
    if (!unauthenticated) reportFailure("AUTH_PROXY", error);
  }
  const protectedPage = /^\/(participant|psychologist|admin)(\/|$)/.test(request.nextUrl.pathname);
  if (protectedPage && unauthenticated) {
    const target = request.nextUrl.clone();
    target.pathname = "/auth/login";
    target.search = "";
    const redirect = NextResponse.redirect(target);
    response.cookies.getAll().forEach(cookie => redirect.cookies.set(cookie));
    response = redirect;
  }
  Object.entries(privateHeaders).forEach(([name, value]) => response.headers.set(name, value));
  return response;
}

export const config = {
  // /help and /privacy stay public; they are matched only so an expiring session is
  // refreshed (and persisted) before their server-resolved back link reads it.
  matcher: ["/participant/:path*", "/psychologist/:path*", "/admin/:path*", "/auth/:path*", "/api/:path*", "/help", "/privacy"],
};
