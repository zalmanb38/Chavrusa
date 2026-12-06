// The one-time 18+ confirmation screen: which pages it stands in front of,
// and where it sends someone afterwards. Kept free of imports so the proxy,
// the page and the tests can all share it.
//
// The database (migration 0050) is what actually enforces the rule; this
// only decides when a signed-in member who has not confirmed is shown the
// screen instead of the page they asked for.

export const AGE_GATE_PATH = "/confirm-age";

/**
 * Set once a member is known to have confirmed, holding their user id, so
 * the proxy stops asking the database on every page. It is only a
 * shortcut: a forged cookie skips the screen, not the database rules.
 */
export const AGE_OK_COOKIE = "cl_age_ok";

/**
 * Pages that never wait for the confirmation. Help, reporting, the legal
 * pages and every sign-in and recovery step have to stay reachable, and
 * the screen itself must not redirect to itself.
 */
const OPEN_PATHS = new Set([
  "/",
  AGE_GATE_PATH,
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/contact",
  "/safety",
  "/terms",
  "/privacy",
  "/about",
  "/unsubscribe",
]);

/**
 * Whether a page request for `pathname` should show the screen to a
 * signed-in member who has not confirmed. Only locale-prefixed pages are
 * gated; anything else (the auth callback, a path next-intl is about to
 * redirect) passes through untouched.
 */
export function ageGateApplies(
  pathname: string,
  locales: readonly string[],
): boolean {
  const segments = pathname.split("/");
  if (!locales.includes(segments[1] ?? "")) return false;
  const rest = "/" + segments.slice(2).join("/");
  const normalized = rest.length > 1 ? rest.replace(/\/+$/, "") : rest;
  return !OPEN_PATHS.has(normalized);
}

/**
 * Where to go after confirming. Only a same-site path is accepted; anything
 * else, or the screen itself, falls back to the member's profile.
 */
export function ageGateNext(
  value: string | string[] | null | undefined,
  locale: string,
): string {
  const fallback = `/${locale}/profile`;
  const next = Array.isArray(value) ? value[0] : value;
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  if (/[\\\s]/.test(next) || /[\u0000-\u001f\u007f]/.test(next)) return fallback;
  const pathname = next.split(/[?#]/, 1)[0];
  if (pathname.split("/").some((s) => s === "." || s === "..")) return fallback;
  if (/%2f|%5c|%2e/i.test(pathname)) return fallback;
  if (pathname.replace(/\/+$/, "").endsWith(AGE_GATE_PATH)) return fallback;
  return next;
}
