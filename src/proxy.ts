import { createServerClient } from "@supabase/ssr";
import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { countryDefaultLocale, hasLocalePrefix, LOCALE_COOKIE } from "./lib/geo-locale";
import { CACHEABLE_WORK_IDS } from "./lib/library/cacheable-works";
import { libraryEnabled } from "./lib/library/release";
import { AGE_GATE_PATH, AGE_OK_COOKIE, ageGateApplies, isLibraryPath } from "./lib/age-gate";

/**
 * Library pages that may be shared: the three fixed pages, and a work page only if its id is in the catalogue
 * (so a 404 or any other error page is never marked shareable; the proxy cannot see the page's real status).
 */
function isCacheableLibraryPath(pathname: string): boolean {
  if (!libraryEnabled()) return false;
  const rest = pathname.replace(/^\/(en|he|fr|es|yi)(?=\/)/, "");
  if (rest === pathname || !isLibraryPath(rest)) return false;
  const parts = rest.split("/");
  if (parts.length === 2) return true; // /library
  if (parts.length !== 3) return false; // subject and pathway pages are not shared
  const seg = parts[2];
  if (seg === "resources" || seg === "directory") return true;
  const id = /^(W\d+)(?:-|$)/.exec(seg)?.[1];
  return Boolean(id && CACHEABLE_WORK_IDS.has(id));
}

const handleI18nRouting = createIntlMiddleware(routing);

export async function proxy(request: NextRequest) {
  // The OAuth/email-confirmation callback is a locale-agnostic route
  // handler; skip locale rewriting so the `code` query param survives.
  const isAuthCallback = request.nextUrl.pathname.startsWith("/auth/");
  // First visit to a bare path with no remembered language: choose by country (Israel Hebrew, France French, otherwise English).
  // An explicit language in the URL and a saved choice are never overridden, so nobody is bounced after picking a language.
  if (
    !isAuthCallback &&
    !hasLocalePrefix(request.nextUrl.pathname, routing.locales) &&
    !request.cookies.get(LOCALE_COOKIE)
  ) {
    request.cookies.set(LOCALE_COOKIE, countryDefaultLocale(request.headers.get("x-vercel-ip-country")));
  }
  // Bare URLs vary by country or saved choice even without Accept-Language. Keep the temporary redirect.
  const response = isAuthCallback
    ? NextResponse.next()
    : handleI18nRouting(request);

  // A page at a language-prefixed URL is built once and shared, and a shared
  // cache cannot store a response that sets a cookie. next-intl would set the
  // remembered-language cookie on every such visit, so it is dropped here and
  // written by the browser instead (LocaleRemember). Bare-path redirects keep it.
  if (!isAuthCallback && hasLocalePrefix(request.nextUrl.pathname, routing.locales)) {
    const kept = response.headers.getSetCookie().filter((c) => !c.startsWith(`${LOCALE_COOKIE}=`));
    response.headers.delete("set-cookie");
    kept.forEach((c) => response.headers.append("set-cookie", c));
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Refresh the auth session so server components see an up-to-date user.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // The one-time 18+ confirmation. A signed-in member who has not
  // confirmed is shown the screen in place of any member page; help,
  // legal, sign-in and recovery pages stay open (see age-gate.ts). Only
  // page loads are redirected: a form post or server action is left to
  // the database rules (migration 0050), which are what actually enforce
  // this, so nothing a member is in the middle of is cut off mid-request.
  if (
    user &&
    request.method === "GET" &&
    !isAuthCallback &&
    !(response.status >= 300 && response.status < 400) &&
    request.cookies.get(AGE_OK_COOKIE)?.value !== user.id &&
    ageGateApplies(request.nextUrl.pathname, routing.locales)
  ) {
    const { data, error } = await supabase
      .from("age_confirmations")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      // Never lock members out over a lookup failure: the database rules
      // still refuse anything that needs the confirmation.
      console.error("age gate: lookup failed", error.message);
    } else if (data) {
      response.cookies.set(AGE_OK_COOKIE, user.id, {
        httpOnly: true,
        sameSite: "lax",
        secure: request.nextUrl.protocol === "https:",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
      });
    } else {
      const locale = request.nextUrl.pathname.split("/")[1];
      const gate = request.nextUrl.clone();
      gate.pathname = `/${locale}${AGE_GATE_PATH}`;
      gate.search = "";
      gate.searchParams.set(
        "next",
        request.nextUrl.pathname + request.nextUrl.search,
      );
      const redirect = NextResponse.redirect(gate);
      // Keep the refreshed session cookies the client above may have set.
      response.cookies
        .getAll()
        .forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
  }

  // The Torah Library renders the same page for everyone: it holds nothing
  // personal, and the header is filled in by the browser. Only the query string
  // (search, filters, page) makes a library page differ, so a request with none
  // can be shared. Anything with a query string, and every other path, is left
  // exactly as the framework answers it.
  if (
    request.method === "GET" &&
    !request.nextUrl.search &&
    response.status === 200 &&
    // Never share a response that sets a cookie (a refreshed sign-in, for instance).
    response.headers.getSetCookie().length === 0 &&
    isCacheableLibraryPath(request.nextUrl.pathname)
  ) {
    response.headers.set("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  }

  return response;
}

export const config = {
  matcher: [
    // The proxy runs ahead of filesystem routes, so anything served from
    // public/ has to be excluded here or next-intl rewrites it to a
    // locale path and it 404s. That covers site-verification files,
    // robots.txt and sitemap.xml — all of which have to answer on the
    // bare domain, with no /en prefix. The typefaces in public/fonts are
    // here for the same reason, and for one of their own: a stylesheet
    // asks for a font at the path it was written with, so a redirect to
    // /en/fonts/… is not followed into a usable font — the page simply
    // falls back to Georgia with no error anywhere.
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|html|txt|xml|json|pdf|map|woff2|woff|ttf|otf|webmanifest|js)$).*)",
  ],
};
