import { NextResponse } from "next/server";
import { resolveKey } from "@/lib/learning-center/item-key";
import { learningApi, libraryProjection, loadSettings, loadShelf } from "@/lib/learning-center/server";

/** The member's own learning data, as one downloadable file. */
export async function GET(request: Request) {
  const ctx = await learningApi(request, false);
  if (!ctx.ok) return ctx.response;
  const [settings, shelf] = await Promise.all([
    loadSettings(ctx.supabase, ctx.user.id),
    loadShelf(ctx.supabase, ctx.user.id),
  ]);
  const projection = libraryProjection();
  const payload = {
    format: "chavrusa-learning-export-1",
    exportedAt: new Date().toISOString(),
    settings,
    shelf: shelf.map((r) => {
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
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
