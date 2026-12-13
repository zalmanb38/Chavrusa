import { NextResponse } from "next/server";
import { resolveKey } from "@/lib/learning-center/item-key";
import { DEFAULT_SETTINGS } from "@/lib/learning-center/settings";
import { learningApi, libraryProjection, noStore, rpcFailure } from "@/lib/learning-center/server";

type ExportItem = { item_key: string; kind: string; status: string; note: string; created_at: string; updated_at: string };
type ExportSnapshot = { settings: { timezone: string; location: string; week_starts_on: string } | null; items: ExportItem[] };

/**
 * The member's own learning data, as one downloadable file, from one consistent database snapshot.
 * A failed read is an error response, never an empty file. A member's right to download their data does not
 * depend on the feature being switched on.
 */
export async function GET(request: Request) {
  const ctx = await learningApi(request, false, { ownerRights: true });
  if (!ctx.ok) return ctx.response;
  const { data, error } = await ctx.supabase.rpc("learning_export");
  if (error) return rpcFailure("export", error);
  const snap = data as ExportSnapshot | null;
  if (!snap || !Array.isArray(snap.items)) {
    // The function always returns an object with an items array; anything else is a failure, not "no data".
    return NextResponse.json({ error: "failed" }, { status: 500, headers: noStore });
  }
  const projection = libraryProjection();
  const payload = {
    format: "chavrusa-learning-export-1",
    exportedAt: new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS, ...(snap.settings ?? {}) },
    shelf: snap.items.map((r) => {
      const item = projection ? resolveKey(r.item_key, projection) : null;
      return {
        key: r.item_key,
        kind: r.kind,
        status: r.status,
        note: r.note,
        savedAt: r.created_at,
        updatedAt: r.updated_at,
        // Readable context for the member's own copy. Null once the Library no longer lists the item.
        title: item ? [item.title.hebrew, item.title.latin].filter(Boolean).join(" ") : null,
        place: item?.scopeLabel?.latin ?? null,
        availableInLibrary: Boolean(item),
      };
    }),
  };
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="my-learning-data.json"',
      ...noStore,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
