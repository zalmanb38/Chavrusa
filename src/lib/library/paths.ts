// Library paths for the sitemap: the home, plus every work that has at least
// one listed resource (thin pages are not advertised). Pure; the caller
// decides when the library is public.
import { subjectSlug, workSlug } from "./view";
import type { Projection } from "./types";

export function libraryPathsFor(p: Projection): string[] {
  const withResources = new Set(p.resources.flatMap((r) => r.associations.map((a) => a.workId)));
  const subjects = [...new Set(p.works.filter((w) => withResources.has(w.id)).map((w) => w.category))];
  return [
    "/library",
    "/library/directory",
    ...(p.pathways ?? []).map((pw) => `/library/pathway/${pw.id}`),
    ...subjects.map((c) => `/library/subject/${subjectSlug(c)}`),
    ...p.works.filter((w) => withResources.has(w.id)).map((w) => `/library/${workSlug(w)}`),
  ];
}
