// Library wording. DRAFT: lives in src/content/library/draft-copy.json until
// each string is approved in all four locales and folded into messages/*.json.
import { createTranslator } from "next-intl";
import draft from "@/content/library/draft-copy.json";

type Draft = Record<string, { navLibrary: string; Meta: Record<string, string>; Library: Record<string, unknown> }>;

type Translate = ((key: string, values?: Record<string, string | number>) => string) & { has: (key: string) => boolean };

function translator(locale: string, namespace: "Library" | "LibraryMeta"): Translate {
  const d = (draft as unknown as Draft)[locale] ?? (draft as unknown as Draft).en;
  return (createTranslator as (options: unknown) => unknown)({
    locale,
    namespace,
    messages: { Library: d.Library, LibraryMeta: d.Meta } as never,
  }) as Translate;
}

export function libraryCopy(locale: string): Translate {
  return translator(locale, "Library");
}

export function libraryMetaCopy(locale: string): Translate {
  return translator(locale, "LibraryMeta");
}

export function libraryNavLabel(locale: string): string {
  return ((draft as unknown as Draft)[locale] ?? (draft as unknown as Draft).en).navLibrary;
}

/** Subject name for a catalogue category; unknown categories show as-is. */
export function libraryCategory(locale: string, category: string): string {
  const d = (draft as unknown as Draft)[locale] ?? (draft as unknown as Draft).en;
  const cat = d.Library.cat as Record<string, string> | undefined;
  return cat?.[category] ?? category;
}

/** Display name of a work collection (a Seder, Chumash/Neviim/Kesuvim, a Rebbe); unknown collections show as-is. */
export function libraryCollection(locale: string, collection: string): string {
  const d = (draft as unknown as Draft)[locale] ?? (draft as unknown as Draft).en;
  const coll = d.Library.coll as Record<string, string> | undefined;
  return coll?.[collection] ?? collection;
}
