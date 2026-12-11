// Sitemap entries for the library. Empty unless the library is public, so a
// private test build or an unreleased deployment advertises nothing.
import { loadLibrary } from "./data";
import { libraryPathsFor } from "./paths";
import { libraryMode } from "./release";

export function libraryPaths(): string[] {
  if (libraryMode() !== "public") return [];
  const lib = loadLibrary();
  return lib ? libraryPathsFor(lib.projection) : [];
}
