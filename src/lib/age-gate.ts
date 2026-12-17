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
  // A member's own download and delete of their learning data (owner approved). The page still requires sign-in and
  // offers nothing that creates or changes a record; every other Learning page stays behind the confirmation.
  "/learning/your-data",
]);

/**
 * The public, read-only Torah Library: exactly its own routes, nothing that merely starts with the same letters.
 *   /library                       home
 *   /library/resources             all learning resources
 *   /library/pathway/<id>          a pathway
 *   /library/subject/<slug>        a subject
 *   /library/<work>                a sefer (ID and slug)
 * Every segment must be a plain token: no dot segments, no empty segments, no encoded slash, dot or backslash.
 * (Whether the library exists at all is decided separately by its release switch, which returns 404 while it is off.)
 */
const LIBRARY_TOKEN = /^[A-Za-z0-9][A-Za-z0-9_~%-]*$/;
export function isLibraryPath(path: string): boolean {
  const parts = path.split("/");
  if (parts[0] !== "" || parts[1] !== "library") return false;
  const rest = parts.slice(2);
  if (rest.length === 0) return true;
  if (rest.length > 2) return false;
  for (const p of rest) if (!LIBRARY_TOKEN.test(p) || /%(2e|2f|5c|00)/i.test(p)) return false;
  if (rest.length === 1) return true;
  return rest[0] === "pathway" || rest[0] === "subject";
}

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
  // The Torah Library is public, read-only and needs no confirmation (its own routes only).
  if (isLibraryPath(normalized)) return false;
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
