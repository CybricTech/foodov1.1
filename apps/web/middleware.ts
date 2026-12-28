/**
 * Next.js Middleware — Auth guards + session refresh.
 *
 * Routes:
 *   /dashboard/* — requires authenticated merchant_owner or merchant_staff
 *   /admin/*     — requires authenticated super_admin
 *   /[slug]/*    — public; slug validation happens in the layout Server Component
 *   /delivery/*  — public; token validation happens in the page Server Component
 *
 * PERF: anonymous public-storefront traffic (no Supabase auth cookie, not headed
 * for /dashboard or /admin) takes a FAST PATH that skips the Supabase client and
 * getUser() entirely — no auth round-trip and no Set-Cookie, so those responses
 * stay edge-cacheable. The session-refresh + poisoned-cookie logic only runs when
 * an sb-* cookie is actually present or the route is auth-gated. (See the
 * 2026-06-11 usage-exhaustion incident: getUser() ran on every request.)
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@foodo/database";
import type { CookieOptions } from "@supabase/ssr";
import { isOffline } from "@foodo/utils";
import { classifyHost, isHostRootPath, legacyRedirectHost } from "@/lib/site";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostname = request.headers.get("host") ?? "";

  // ─── Legacy domain (kitchyn.app) → foodo.ng ──────────────────────────────
  // Same subdomain, same path, permanent. Printed QR flyers and old links keep
  // working. /api is exempt so Paystack / Bolt webhooks and the merchant app
  // keep landing until their URLs are switched (a 301 would turn a webhook
  // POST into a GET); /ingest is the analytics proxy.
  const legacyHost = legacyRedirectHost(hostname);
  if (legacyHost && !pathname.startsWith("/api/") && !pathname.startsWith("/ingest")) {
    const target = request.nextUrl.clone();
    target.protocol = "https:";
    target.host = legacyHost;
    target.port = "";
    return NextResponse.redirect(target, 301);
  }

  // ─── Subdomain routing classification (no Supabase needed) ──────────────────
  // classifyHost() is shared with robots.ts/sitemap.ts so the reserved-subdomain
  // list can't drift between "how we route it" and "how we index it".
  const host = classifyHost(hostname);
  const isDashboardSub = host.role === "dashboard";
  const isAdminSub     = host.role === "admin";
  const isStorefrontSub = host.role === "storefront";
  const storefrontSlug = host.role === "storefront" ? host.slug : null;

  // Only /dashboard and /admin (by path or subdomain) require a session.
  const isProtectedPath =
    (pathname.startsWith("/dashboard") && !pathname.startsWith("/dashboard/login")) ||
    (pathname.startsWith("/admin") && !pathname.startsWith("/admin/login"));
  const needsAuth = isDashboardSub || isAdminSub || isProtectedPath;

  // ─── Fast path: anonymous public traffic ────────────────────────────────────
  // No sb-* auth cookie and not auth-gated → skip the Supabase client + the
  // getUser() round-trip entirely. The response carries no Set-Cookie, so the
  // storefront stays edge-cacheable. Anything carrying an sb-* cookie (a logged-in
  // merchant/admin browsing a storefront, or a poisoned stale cookie) falls
  // through to the full path below, preserving all existing behaviour.
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));

  /**
   * The path a storefront-subdomain request should be rewritten to, or null when
   * it must be served as-is. Shared by both the fast path and the cookie-bearing
   * path below so the two can't diverge.
   *
   * Exclusions:
   *   /api      — API routes are host-agnostic
   *   /ingest   — PostHog reverse proxy (next.config.mjs rewrites). Rewriting it
   *               to /{slug}/ingest breaks client-side analytics on storefront
   *               subdomains, so only server-side events would reach PostHog.
   *   robots.txt / sitemap.xml / manifest.webmanifest — must resolve at the host
   *               root to be honoured at all (see isHostRootPath).
   *   /{slug}   — already in storefront form; rewriting would double the prefix.
   */
  function storefrontRewritePath(): string | null {
    if (!storefrontSlug) return null;
    if (pathname.startsWith("/api")) return null;
    if (pathname.startsWith("/ingest")) return null;
    if (isHostRootPath(pathname)) return null;
    if (pathname.startsWith(`/${storefrontSlug}`)) return null;
    return pathname === "/" ? `/${storefrontSlug}` : `/${storefrontSlug}${pathname}`;
  }

  if (!needsAuth && !hasAuthCookie) {
    const rewritePath = storefrontRewritePath();
    if (rewritePath) {
      return NextResponse.rewrite(new URL(rewritePath, request.url));
    }
    return NextResponse.next();
  }

  // ─── Authenticated / cookie-bearing path ────────────────────────────────────
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // If env vars are missing, skip auth checks and let the request through
  if (!supabaseUrl || !supabaseAnonKey) {
    console.error("Missing Supabase env vars in middleware");
    return supabaseResponse;
  }

  const supabase = createServerClient<Database>(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // IMPORTANT: Do NOT add logic between createServerClient and getUser().
  // Refer to: https://supabase.com/docs/guides/auth/server-side/nextjs
  //
  // Wrap in a 5s timeout so a Supabase connectivity issue never hangs the
  // middleware indefinitely. On timeout we skip the auth redirect and let the
  // request reach the Server Component, where getDashboardUser() runs its own
  // auth check and can still enforce access.
  //
  // PERF NOTE: getDashboardUser() calls supabase.auth.getUser() again — a second
  // ~600ms auth-server round-trip per request on top of this one (the single
  // biggest dashboard latency cost; see docs/performance-audit-2026-06.md). The
  // safe fix is migrating Supabase to asymmetric JWT signing keys so both calls
  // verify the token locally via getClaims() instead of over the network.
  let user: Awaited<ReturnType<typeof supabase.auth.getUser>>["data"]["user"] = null;
  let authCheckFailed = false;
  try {
    const result = await Promise.race([
      supabase.auth.getUser(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("supabase_timeout")), 5000)
      ),
    ]);
    user = result.data.user;
    // getUser() returns, rather than throws, when it can't reach the auth
    // server. That says nothing about the session, so don't sign anyone out.
    if (!user && result.error && isOffline(result.error)) {
      console.warn("[middleware] auth server unreachable, keeping the session");
      authCheckFailed = true;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === "supabase_timeout") {
      console.warn("[middleware] Supabase unreachable — skipping auth redirect, Server Components will handle auth");
      authCheckFailed = true;
    } else {
      console.error("[middleware] getUser error:", msg);
    }
  }

  // Copy supabaseResponse cookies onto any new response we create.
  // Per Supabase SSR docs: every response returned from middleware MUST carry
  // the same Set-Cookie headers as supabaseResponse, otherwise the browser and
  // server go out of sync and the session gets stuck in a broken/403 state.
  function withSessionCookies(res: NextResponse): NextResponse {
    supabaseResponse.cookies.getAll().forEach(({ name, value }) => {
      res.cookies.set(name, value);
    });
    return res;
  }

  // If Supabase definitively reported "no user" but the request carries auth
  // cookies, the cookies are poisoned — clear them so the user isn't trapped
  // in a permanent 403 state. (Skip when authCheckFailed: that's a Supabase
  // outage, not a bad cookie, so don't punish the user for it.)
  function clearPoisonedAuthCookies(res: NextResponse) {
    if (user || authCheckFailed) return;
    for (const c of request.cookies.getAll()) {
      if (c.name.startsWith("sb-")) {
        res.cookies.set(c.name, "", { maxAge: 0, path: "/" });
      }
    }
  }

  // ─── Subdomain routing ─────────────────────────────────────────────────────
  // dashboard.foodo.ng/ → redirect to /dashboard (all /dashboard/* paths work as-is)
  if (isDashboardSub && pathname === "/") {
    return withSessionCookies(NextResponse.redirect(new URL("/dashboard", request.url)));
  }

  // admin.foodo.ng/ → redirect to /admin
  if (isAdminSub && pathname === "/") {
    return withSessionCookies(NextResponse.redirect(new URL("/admin", request.url)));
  }

  // slug.foodo.ng/* → rewrite to /{slug}/*. See storefrontRewritePath() above
  // for the exclusion list.
  if (isStorefrontSub) {
    const rewritePath = storefrontRewritePath();
    if (rewritePath) {
      const rewriteRes = withSessionCookies(NextResponse.rewrite(new URL(rewritePath, request.url)));
      clearPoisonedAuthCookies(rewriteRes);
      return rewriteRes;
    }
  }

  // ─── Merchant Dashboard guard ──────────────────────────────────────────────
  if (pathname.startsWith("/dashboard") && !pathname.startsWith("/dashboard/login")) {
    // Only redirect to login if we know for certain the user is unauthenticated.
    // If getUser() timed out (authCheckFailed), let the Server Component handle
    // auth via getSession() (cookie-based, no network needed).
    if (!user && !authCheckFailed) {
      const loginUrl = new URL("/dashboard/login", request.url);
      loginUrl.searchParams.set("redirect", pathname + request.nextUrl.search);
      const redirectRes = withSessionCookies(NextResponse.redirect(loginUrl));
      clearPoisonedAuthCookies(redirectRes);
      return redirectRes;
    }
  }

  // ─── Super Admin guard ─────────────────────────────────────────────────────
  if (pathname.startsWith("/admin") && !pathname.startsWith("/admin/login")) {
    if (!user && !authCheckFailed) {
      const loginUrl = new URL("/admin/login", request.url);
      loginUrl.searchParams.set("redirect", pathname + request.nextUrl.search);
      const redirectRes = withSessionCookies(NextResponse.redirect(loginUrl));
      clearPoisonedAuthCookies(redirectRes);
      return redirectRes;
    }
  }

  // Clear poisoned cookies on all routes (including storefront) so a stale
  // Supabase session on *.foodo.ng doesn't keep sending large cookie headers
  // that trigger Vercel's WAF — the root cause of the recurring storefront 403.
  clearPoisonedAuthCookies(supabaseResponse);
  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder files
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
