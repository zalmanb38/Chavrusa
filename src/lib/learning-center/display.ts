// Turns a shelf row into what the page shows, resolving its key afresh against
// the catalogue so a withdrawn item is shown as unavailable, never hidden.
import { libraryCategory, libraryCopy } from "@/lib/library/copy";
import type { Projection } from "@/lib/library/types";
import type { ShelfEntry } from "@/components/learning/ShelfList";
import { resolveKey } from "./item-key";
import { browseHrefForTopic, topicForWork } from "./matching";
import type { ShelfRow } from "./shelf";

type T = (key: string, values?: Record<string, string | number>) => string;

const KIND_KEY = { work: "itemWork", resource: "itemResource", pathway: "itemPathway", ref: "itemRef" } as const;

export function describeRow(row: ShelfRow, projection: Projection | null, locale: string, t: T): ShelfEntry {
  const kindLabel = t(KIND_KEY[row.kind]);
  const item = projection ? resolveKey(row.item_key, projection) : null;
  if (!item) {
    return { id: row.id, status: row.status, note: row.note, available: false, kindLabel, hebrew: null, latin: "", detail: "", href: null, external: false, chavrusaHref: null };
  }
  const lib = libraryCopy(locale);
  let detail = "";
  if (item.kind === "resource") detail = item.provider ?? "";
  else if (item.kind === "work" && item.category) detail = libraryCategory("he", item.category);
  else if (item.kind === "ref" && item.scope && item.scopeLabel) {
    // Torah references and subjects read in Hebrew on every locale; the catalogued Latin form is the fallback.
    const he = item.scopeLabel.hebrew;
    const label = he ?? item.scopeLabel.latin;
    detail = item.scope.scheme === "bavli" ? `${he ? libraryCopy("he")("dafL") : lib("dafL")} ${label}` : label;
  }
  const topic = item.work ? topicForWork(item.work) : null;
  return {
    id: row.id, status: row.status, note: row.note, available: true, kindLabel,
    hebrew: item.title.hebrew, latin: item.title.latin, detail,
    href: item.href, external: item.external,
    chavrusaHref: topic ? browseHrefForTopic(topic) : null,
  };
}
