import { locales, type Locale } from "@/i18n/routing";

export type AuthFlow = "google" | "confirmation";

export function authLocale(value: string | null | undefined): Locale | undefined {
  return locales.find((locale) => locale === value);
}

function containsControlCharacter(value: string): boolean {
  return [...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
}

export function authReturnPath(value: string | null): string {
  if (!value || containsControlCharacter(value)) return "/profile";

  let pathname = value.split(/[?#]/, 1)[0];
  // Inspect the path separately so escaped characters in search filters
  // and fragments remain intact. Reject nested escapes that can change
  // the meaning of a path when another layer decodes it.
  for (let depth = 0; depth < 5; depth += 1) {
    if (
      !pathname.startsWith("/") ||
      pathname.includes("//") ||
      /[\\\s?#]/.test(pathname) ||
      containsControlCharacter(pathname) ||
      pathname.split("/").some((segment) => segment === "." || segment === "..")
    ) return "/profile";
    if (!pathname.includes("%")) return value;
    if (/%2f/i.test(pathname)) return "/profile";
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      return "/profile";
    }
  }
  return "/profile";
}

export function localizedAuthPath(path: string, locale: Locale | undefined): string {
  if (!locale) return path;
  const boundary = path.search(/[?#]/);
  const pathname = boundary < 0 ? path : path.slice(0, boundary);
  const suffix = boundary < 0 ? "" : path.slice(boundary);
  const firstSegment = pathname.split("/")[1];
  const relative = authLocale(firstSegment) ? pathname.slice(firstSegment.length + 1) : pathname;
  return `/${locale}${relative === "/" ? "" : relative}${suffix}`;
}

export function authCallbackUrl(origin: string, next: string, locale: string, flow: AuthFlow): string {
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("next", authReturnPath(next));
  const selectedLocale = authLocale(locale);
  if (selectedLocale) url.searchParams.set("locale", selectedLocale);
  url.searchParams.set("flow", flow);
  return url.toString();
}

/**
 * What a callback URL without a usable code means for an email change.
 *
 * With secure email change on, the first confirmation click cannot sign
 * anyone in: Supabase has only collected one of two confirmations, so it
 * redirects back with a message and no code. That is a success, and the
 * only thing telling it apart from a dead link is the absence of any
 * error parameter plus Supabase's own message.
 *
 * "pending": confirmation accepted, waiting for the other address.
 * "check":   no code and no error in the query. The message may be in the
 *            URL fragment, which only the browser can read.
 * "failed":  an error is present, or nothing recognisable.
 */
export type EmailChangeOutcome = "pending" | "check" | "failed";

const CONFIRMATION_ACCEPTED = /confirmation link accepted/i;

export function classifyEmailChangeReturn(params: URLSearchParams): EmailChangeOutcome {
  if (params.has("error") || params.has("error_code") || params.has("error_description")) {
    return "failed";
  }
  const message = params.get("message");
  if (message !== null) {
    return message.length < 300 && CONFIRMATION_ACCEPTED.test(message) ? "pending" : "failed";
  }
  return "check";
}

export function isEmailChangeNext(next: string | null): boolean {
  return /[?&]emailChanged=1(?:$|[&#])/.test(next ?? "");
}
