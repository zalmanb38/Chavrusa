import { NextResponse, type NextRequest } from "next/server";

/**
 * Turns next-intl's temporary redirect to the default language into a
 * permanent one, but only where the answer cannot depend on the visitor.
 *
 * `/` and an unprefixed path such as `/privacy` are sent to a locale by
 * next-intl with a 307, from the NEXT_LOCALE cookie or Accept-Language.
 * Search engines treat a 307 as "may change", so they kept `/` as the
 * canonical address of the English page. A request with neither a cookie
 * nor an Accept-Language header (which is how crawlers ask) always lands on
 * the default language, so a permanent 308 is true for it. Anybody with a
 * language signal keeps the 307, and the 308 is marked uncacheable so no
 * browser can pin a language to it.
 *
 * The query string travels in the Location header untouched, cookies set by
 * the original response are carried over, and nothing else is altered.
 */
export function permanentDefaultRedirect(
  request: NextRequest,
  response: NextResponse,
): NextResponse {
  if (response.status !== 307) return response;
  if (request.method !== "GET" && request.method !== "HEAD") return response;
  if (request.headers.get("accept-language")) return response;
  if (request.cookies.has("NEXT_LOCALE")) return response;
  const location = response.headers.get("location");
  if (!location) return response;

  const permanent = NextResponse.redirect(location, 308);
  response.headers.forEach((value, name) => {
    if (name !== "location") permanent.headers.append(name, value);
  });
  permanent.headers.set("cache-control", "private, no-store");
  permanent.headers.append("vary", "Accept-Language, Cookie");
  return permanent;
}
