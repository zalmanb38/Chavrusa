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
