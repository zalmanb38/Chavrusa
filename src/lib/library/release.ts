// The release switch.
//
// Three gates stay separate: editorial approval (the register), private
// testing, and public release. This is the last two. Public release is a
// constant in code, changed only by a reviewed release change, so no
// environment setting on a server can turn the library on by accident.
// Private testing needs an environment variable AND a non-production build,
// so a production deployment can never serve unreleased catalogue data.

export const LIBRARY_PUBLIC_RELEASED = false;

export type LibraryMode = "off" | "private" | "public";

export function libraryMode(
  env: { LIBRARY_MODE?: string; NODE_ENV?: string } = process.env,
): LibraryMode {
  if (LIBRARY_PUBLIC_RELEASED) return "public";
  if (env.LIBRARY_MODE === "private" && env.NODE_ENV !== "production") {
    return "private";
  }
  return "off";
}

/** Whether library pages, links and sitemap entries may exist at all. */
export function libraryEnabled(
  env?: { LIBRARY_MODE?: string; NODE_ENV?: string },
): boolean {
  return libraryMode(env) !== "off";
}
