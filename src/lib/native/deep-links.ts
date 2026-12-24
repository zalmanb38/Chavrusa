/**
 * Maps an incoming universal/app link or push-notification target to a path
 * inside the site. Pure and strict: only https links to our own host, only
 * known sections, never a redirect to another origin.
 */
const HOSTS = new Set(["chavrusalink.com", "www.chavrusalink.com"]);
const LOCALES = new Set(["en", "he", "fr", "es", "yi"]);
// Sections a link or notification may open. Admin and auth callbacks are deliberately absent.
const SECTIONS = new Set([
  "", "browse", "suggested", "requests", "matches", "notifications", "my-learning", "learning",
  "library", "profile", "ai-chavrusa", "safety", "about", "contact",
]);

export function pathFromLink(input: string): string | null {
  let url: URL;
  try {
    url = /^\//.test(input) && !input.startsWith("//") ? new URL(input, "https://chavrusalink.com") : new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !HOSTS.has(url.hostname) || url.username || url.password) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.some((p) => p === ".." || p === ".")) return null;
  const locale = parts[0] && LOCALES.has(parts[0]) ? parts.shift()! : null;
  if (!SECTIONS.has(parts[0] ?? "")) return null;
  const path = "/" + [locale, ...parts].filter(Boolean).join("/");
  return path + (url.search.length <= 200 ? url.search : "");
}
