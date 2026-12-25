// Names a plan task for the page by resolving its key afresh against the catalogue (a withdrawn item shows as unavailable).
import { libraryCategory, libraryCopy } from "@/lib/library/copy";
import type { Projection } from "@/lib/library/types";
import { resolveKey } from "./item-key";

export interface TaskView { available: boolean; hebrew: string | null; latin: string; detail: string; href: string | null; external: boolean }

export function describeKey(key: string, projection: Projection | null, locale: string): TaskView {
  const item = projection ? resolveKey(key, projection) : null;
  if (!item) return { available: false, hebrew: null, latin: "", detail: "", href: null, external: false };
  const lib = libraryCopy(locale);
  let detail = "";
  if (item.kind === "resource") detail = item.provider ?? "";
  else if (item.kind === "work" && item.category) detail = libraryCategory(locale, item.category);
  else if (item.kind === "ref" && item.scope && item.scopeLabel) {
    const label = locale === "he" ? (item.scopeLabel.hebrew ?? item.scopeLabel.latin) : item.scopeLabel.latin;
    detail = item.scope.scheme === "bavli" ? `${lib("dafL")} ${label}` : label;
  }
  return { available: true, hebrew: item.title.hebrew, latin: item.title.latin, detail, href: item.href, external: item.external };
}
